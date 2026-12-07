import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import replace
from http import HTTPStatus
from pathlib import Path
from uuid import UUID, uuid4

import httpx2
import pytest
from arq.connections import ArqRedis
from arq.connections import RedisSettings as QueueRedisSettings
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import AsyncEngine

from deckly import main
from deckly.application.documents import FetchRecording, UploadDocument
from deckly.application.generations import CreateGeneration
from deckly.application.ports import IdempotencyScope
from deckly.config import AppSettings, CacheSettings, DatabaseSettings, ObservabilitySettings, Settings
from deckly.config import RedisSettings as DecklyRedisSettings
from deckly.domain.document import RECORDING_FORMATS, Document, DocumentFormat
from deckly.domain.exceptions import DocumentNotSupportedForGenerationError, InvalidGenerationRequestError
from deckly.domain.generation import GenerationRequest, SourceKind
from deckly.domain.notes.note_type import NoteType
from deckly.infrastructure.card_generator.note_types import NOTE_TYPE_HANDLERS
from deckly.infrastructure.queue import create_bounded_pool
from deckly.transport.dependencies import (
    CREATE_GENERATION_STATE,
    FETCH_RECORDING_STATE,
    UPLOAD_DOCUMENT_STATE,
    UPLOAD_RECORDING_STATE,
)
from tests.domain.builders import T0
from tests.fakes import (
    ADDRESS,
    DOCUMENT_MAX_BYTES,
    RECORDING_MAX_BYTES,
    Harness,
    InMemoryQuota,
    document_request,
    fresh_observability,
    generation_request,
)
from tests.test_config import set_cache_environment, set_database_environment, settings_from_environment

pytestmark = pytest.mark.anyio

CLOSED_PORT = 1
DATABASE_URL = f"postgresql+asyncpg://deckly:deckly@127.0.0.1:{CLOSED_PORT}/deckly"
REDIS_URL = f"redis://127.0.0.1:{CLOSED_PORT}/0"
CLIENT_ID = UUID("0b6f7c1e-4a3d-4f2e-9c8b-7a6d5e4f3a21")
UNLIMITED_JOBS = 1000
BASE_ENVIRONMENT = {
    "DECKLY_LIMIT_DOCUMENT_MAX_BYTES": str(DOCUMENT_MAX_BYTES),
    "DECKLY_LIMIT_RECORDING_MAX_BYTES": str(RECORDING_MAX_BYTES),
    "DECKLY_LIMIT_GENERATION_JOB_TIMEOUT_SECONDS": "720",
    "DECKLY_TRANSCRIPTION_JOB_TIMEOUT_SECONDS": "1080",
}
VISION_ENVIRONMENT = {
    "DECKLY_PROVIDER_VISION_API_KEY": "vision-test-key",
    "DECKLY_PROVIDER_VISION_MODEL_NAME": "gemini-test",
}

FLAG_COMBINATIONS = pytest.mark.parametrize(
    ("vision", "transcription"),
    [(False, False), (False, True), (True, False), (True, True)],
    ids=["neither", "transcription", "vision", "both"],
)


def deployment_settings(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, *, vision: bool, transcription: bool
) -> Settings:
    monkeypatch.chdir(tmp_path)
    for name in [name for name in os.environ if name.startswith("DECKLY_")]:
        monkeypatch.delenv(name)
    set_database_environment(monkeypatch, DATABASE_URL)
    set_cache_environment(monkeypatch, idempotency_ttl="86400", retention="86400")
    monkeypatch.setenv("DECKLY_REDIS_URL", REDIS_URL)
    monkeypatch.setenv("DECKLY_REDIS_CONNECT_TIMEOUT_SECONDS", "1")
    monkeypatch.setenv("DECKLY_REDIS_CONNECT_RETRIES", "0")
    monkeypatch.setenv("DECKLY_VERSION", "1.2.3")
    monkeypatch.setenv("DECKLY_LOG_LEVEL", "INFO")
    monkeypatch.setenv("DECKLY_PROBLEM_TYPE_BASE_URL", "https://api.example.com/problems")
    monkeypatch.setenv("DECKLY_OBSERVABILITY_TRACE_EXPORTER", "none")
    monkeypatch.setenv("DECKLY_OBSERVABILITY_WORKER_METRICS_HOST", "127.0.0.1")
    monkeypatch.setenv("DECKLY_OBSERVABILITY_WORKER_METRICS_PORT", "9464")
    base = settings_from_environment(
        monkeypatch,
        **BASE_ENVIRONMENT,
        **(VISION_ENVIRONMENT if vision else {}),
        DECKLY_TRANSCRIPTION_ENABLED=str(transcription).lower(),
    )
    return replace(
        base,
        app=AppSettings(),
        database=DatabaseSettings(),
        redis=DecklyRedisSettings(),
        cache=CacheSettings(),
        observability=ObservabilitySettings(),
    )


async def skip_connection_check(engine: AsyncEngine) -> None:
    del engine


async def unconnected_queue_pool(settings: QueueRedisSettings, *, read_timeout_seconds: float) -> ArqRedis:
    return create_bounded_pool(settings, read_timeout_seconds=read_timeout_seconds)


@asynccontextmanager
async def started(settings: Settings, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[FastAPI]:
    monkeypatch.setattr(main, "verify_connection", skip_connection_check)
    monkeypatch.setattr(main, "create_queue_pool", unconnected_queue_pool)
    app = FastAPI()
    for router in main.ROUTERS:
        app.include_router(router, prefix=main.API_PREFIX)
    async with main.build_lifespan(settings, fresh_observability())(app):
        yield app


def wired[T](app: FastAPI, name: str, kind: type[T]) -> T:
    use_case: object = getattr(app.state, name)
    assert isinstance(use_case, kind)
    return use_case


async def reported_capabilities(app: FastAPI) -> dict[str, object]:
    async with httpx2.AsyncClient(transport=httpx2.ASGITransport(app), base_url="http://deckly") as client:
        response = await client.get(f"{main.API_PREFIX}/health")
    assert response.status_code == HTTPStatus.OK, response.text
    body = response.json()
    assert body["status"] == "degraded"
    capabilities: dict[str, object] = body["capabilities"]
    return capabilities


def admission_of(app: FastAPI) -> tuple[CreateGeneration, Harness]:
    harness = Harness()
    create = replace(
        wired(app, CREATE_GENERATION_STATE, CreateGeneration),
        store=harness.store,
        queue=harness.queue,
        quota=InMemoryQuota(per_client=UNLIMITED_JOBS, per_address=UNLIMITED_JOBS),
        moderator=harness.moderator,
        documents=harness.documents,
        telemetry=harness.observability.generation(),
    )
    return create, harness


async def admitted(create: CreateGeneration, request: GenerationRequest) -> bool:
    try:
        await create(request, IdempotencyScope(client_id=CLIENT_ID, idempotency_key=uuid4()), ADDRESS)
    except (InvalidGenerationRequestError, DocumentNotSupportedForGenerationError):
        return False
    return True


def uploaded(document_format: DocumentFormat) -> Document:
    is_page = document_format is DocumentFormat.TEXT
    return Document(
        document_id=uuid4(),
        client_id=CLIENT_ID,
        filename="source",
        size_bytes=1,
        document_format=document_format,
        uploaded_at=T0,
        duration_seconds=1.0 if document_format in RECORDING_FORMATS else None,
        source_url="https://example.com/article" if is_page else None,
    )


def requests_by_source_kind(harness: Harness) -> dict[SourceKind, list[GenerationRequest]]:
    requests: dict[SourceKind, list[GenerationRequest]] = {SourceKind.TOPIC: [generation_request()]}
    for document_format in DocumentFormat:
        document = harness.documents.keep(uploaded(document_format))
        request = document_request(document.document_id)
        requests.setdefault(request.source_kind(document), []).append(request)
    return requests


@FLAG_COMBINATIONS
async def test_reported_note_types_are_exactly_the_ones_generation_admits(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, *, vision: bool, transcription: bool
) -> None:
    settings = deployment_settings(monkeypatch, tmp_path, vision=vision, transcription=transcription)

    async with started(settings, monkeypatch) as app:
        capabilities = await reported_capabilities(app)
        create, _ = admission_of(app)
        accepted = [
            str(note_type)
            for note_type in NoteType
            if await admitted(
                create, replace(generation_request(), note_types=(note_type,), include_images=True)
            )
        ]

    assert capabilities["noteTypes"] == accepted
    assert (NoteType.IMAGE_OCCLUSION in accepted) is vision
    assert set(accepted) - {NoteType.IMAGE_OCCLUSION} == set(NOTE_TYPE_HANDLERS)


@FLAG_COMBINATIONS
async def test_reported_source_kinds_are_exactly_the_ones_generation_admits(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, *, vision: bool, transcription: bool
) -> None:
    settings = deployment_settings(monkeypatch, tmp_path, vision=vision, transcription=transcription)

    async with started(settings, monkeypatch) as app:
        capabilities = await reported_capabilities(app)
        create, harness = admission_of(app)
        requests = requests_by_source_kind(harness)
        outcomes = {
            kind: {await admitted(create, request) for request in requests[kind]} for kind in SourceKind
        }

    assert all(len(outcome) == 1 for outcome in outcomes.values())
    accepted = [str(kind) for kind, outcome in outcomes.items() if outcome == {True}]
    assert capabilities["sourceKinds"] == accepted
    assert (SourceKind.RECORDING in accepted) is transcription


async def test_reported_byte_limits_are_the_ones_the_uploads_enforce(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    settings = deployment_settings(monkeypatch, tmp_path, vision=False, transcription=True)

    async with started(settings, monkeypatch) as app:
        capabilities = await reported_capabilities(app)
        documents = wired(app, UPLOAD_DOCUMENT_STATE, UploadDocument)
        recordings = wired(app, UPLOAD_RECORDING_STATE, UploadDocument)
        fetched = wired(app, FETCH_RECORDING_STATE, FetchRecording)

    assert capabilities["maxDocumentBytes"] == documents.max_bytes == DOCUMENT_MAX_BYTES
    assert capabilities["maxRecordingBytes"] == recordings.max_bytes == RECORDING_MAX_BYTES
    assert fetched.upload.max_bytes == RECORDING_MAX_BYTES
