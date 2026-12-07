import json
from dataclasses import dataclass, replace
from http import HTTPStatus
from pathlib import Path
from uuid import UUID, uuid4

import httpx2
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from deckly.application.exceptions import UpstreamUnavailableError
from deckly.application.pipeline import RunGeneration
from deckly.application.ports import RetrievedPage
from deckly.config import Settings
from deckly.domain.generation import GenerationRequest
from deckly.domain.job import Failed, FailureCode, GenerationJob, Succeeded
from deckly.domain.notes.image_occlusion import ImageOcclusionFields
from deckly.domain.notes.note_type import NoteType
from deckly.domain.source import SourceQuery
from deckly.infrastructure.card_generator.generator import LlmCardGenerator
from deckly.infrastructure.card_generator.note_types import NOTE_TYPE_HANDLERS, OcclusionDraftHandler
from deckly.infrastructure.clock import utc_now
from deckly.infrastructure.job_store import PostgresJobStore
from deckly.infrastructure.media.client import ImageSearch, MediaEndpoint
from deckly.infrastructure.media.commons_client import CommonsImageSearchClient
from deckly.infrastructure.media.fetcher import CommonsMediaFetcher
from deckly.infrastructure.media.thumbnail import CommonsThumbnailClient, ThumbnailEndpoint
from deckly.infrastructure.resilience import ResilientCaller
from deckly.infrastructure.result_cache import cache_key
from deckly.infrastructure.vision.locator import OcclusionLocator, OcclusionStage
from deckly.main import create_app
from deckly.transport.results import GenerationResultBody
from deckly.worker import settings as worker_settings
from deckly.worker.settings import (
    CACHE_REDIS_KEY,
    OBSERVABILITY_KEY,
    RUN_GENERATION_KEY,
    SETTINGS_KEY,
    WorkerContext,
    from_context,
    shutdown,
    startup,
)
from tests.domain.builders import SOURCES, T0
from tests.fakes import (
    MEDIA_LIMITS,
    MEDIA_POLICY,
    FakeCandidateJudge,
    FakeDocuments,
    FakeImageSearchClient,
    FakeLlmClient,
    FakeProviders,
    InMemoryResultCache,
    ManualTime,
    fresh_metrics,
    fresh_observability,
    fresh_probe,
    fresh_telemetry,
    generation_request,
    model_reply,
)
from tests.integration.conftest import DOCUMENT_RETENTION, Cleanup
from tests.occlusion import (
    AORTA,
    DOWNLOAD_POLICY,
    FIXTURES,
    INJECTED_INSTRUCTION_PNG,
    RIGHT_ATRIUM,
    FakeVisionClient,
    vision_reply,
)
from tests.transport.openapi import spec_errors

pytestmark = [pytest.mark.integration, pytest.mark.anyio]

KEYED_JOB_TIMEOUT = 720
KEYED_RECORDING_JOB_TIMEOUT = 1080

RECORDED_SEARCH = json.loads((FIXTURES / "commons_heart_diagram_search.json").read_text())
FIRST_CANDIDATE = min(RECORDED_SEARCH["query"]["pages"], key=lambda page: page["index"])
TERMS = ["Aorta", "Right atrium", "Left ventricle"]
DRAFT = {
    "noteType": "image_occlusion",
    "fields": {"diagram": "labelled diagram of the human heart", "labels": TERMS, "extra": "Four chambers."},
    "sources": [1],
}
BASIC = {"noteType": "basic", "fields": {"front": "How many chambers?", "back": "Four"}, "sources": [1]}
LOCATED = vision_reply(
    "usable",
    (AORTA, [190, 780, 225, 850]),
    (RIGHT_ATRIUM, [490, 180, 525, 360]),
    (len(TERMS) + 1, [10, 10, 40, 300]),
)
OCCLUSION_ONLY = replace(generation_request(), note_types=(NoteType.IMAGE_OCCLUSION,), include_images=True)
MIXED = replace(
    generation_request(), note_types=(NoteType.BASIC, NoteType.IMAGE_OCCLUSION), include_images=True
)


class RecordedWikimedia:
    def __init__(self) -> None:
        self.searches: list[str] = []
        self.downloads: list[str] = []

    def commons(self, request: httpx2.Request) -> httpx2.Response:
        self.searches.append(request.url.params["gsrsearch"])
        return httpx2.Response(200, json=RECORDED_SEARCH)

    def upload(self, request: httpx2.Request) -> httpx2.Response:
        self.downloads.append(str(request.url))
        return httpx2.Response(200, content=INJECTED_INSTRUCTION_PNG, headers={"content-type": "image/png"})


def occlusion_media(wikimedia: RecordedWikimedia, vision: FakeVisionClient) -> CommonsMediaFetcher:
    time = ManualTime()
    endpoint = MediaEndpoint(
        base_url="https://commons.wikimedia.org",
        user_agent="Deckly/test (https://example.com)",
        timeout_seconds=5,
    )
    thumbnails = CommonsThumbnailClient(
        ThumbnailEndpoint(user_agent=endpoint.user_agent, timeout_seconds=5, max_bytes=4 * 1024 * 1024),
        httpx2.MockTransport(wikimedia.upload),
    )
    locator = OcclusionLocator(
        thumbnails=thumbnails,
        download_caller=ResilientCaller(DOWNLOAD_POLICY, time.breaker(), time.runtime(), probe=fresh_probe()),
        vision=vision,
    )
    return CommonsMediaFetcher(
        client=CommonsImageSearchClient(endpoint, httpx2.MockTransport(wikimedia.commons)),
        caller=ResilientCaller(MEDIA_POLICY, time.breaker(), time.runtime(), probe=fresh_probe()),
        judge=FakeCandidateJudge(),
        new_id=uuid4,
        limits=MEDIA_LIMITS,
        occlusion=OcclusionStage(locator=locator, max_drafts=3, deadline_seconds=60, metrics=fresh_metrics()),
    )


async def run_with(
    session_factory: async_sessionmaker[AsyncSession],
    cleanup: Cleanup,
    request: GenerationRequest,
    vision: FakeVisionClient,
) -> tuple[GenerationJob, RecordedWikimedia, InMemoryResultCache]:
    store = PostgresJobStore(session_factory, document_retention=DOCUMENT_RETENTION)
    providers = FakeProviders()
    wikimedia = RecordedWikimedia()
    media = occlusion_media(wikimedia, vision)
    cache = InMemoryResultCache()
    run = RunGeneration(
        store=store,
        cache=cache,
        retriever=providers,
        parser=providers,
        documents=FakeDocuments().sourcing(),
        generator=LlmCardGenerator(
            llm=FakeLlmClient(model_reply({"deck": {"title": "Human heart"}, "notes": [BASIC, DRAFT]})),
            new_id=uuid4,
            handlers=NOTE_TYPE_HANDLERS,
            occlusion=OcclusionDraftHandler(max_drafts=3),
        ),
        moderator=providers,
        media=media,
        clock=utc_now,
        telemetry=fresh_telemetry(),
    )
    job = GenerationJob.queue(uuid4(), T0)
    await store.add(job, request, cleanup.scope())
    try:
        await run(job.job_id)
    finally:
        await media.aclose()
    stored = await store.get(job.job_id)
    assert stored is not None
    return stored, wikimedia, cache


async def test_draft_becomes_an_attributed_occlusion_note_built_on_the_downloaded_commons_thumbnail(
    session_factory: async_sessionmaker[AsyncSession], cleanup: Cleanup
) -> None:
    vision = FakeVisionClient(LOCATED)

    stored, wikimedia, cache = await run_with(session_factory, cleanup, MIXED, vision)

    assert isinstance(stored.state, Succeeded)
    [note] = [note for note in stored.state.result.notes if note.note_type is NoteType.IMAGE_OCCLUSION]
    assert isinstance(note.fields, ImageOcclusionFields)
    [image] = note.media
    assert note.fields.image_id == str(image.media_id)
    assert [region.label for region in note.fields.regions] == ["Aorta", "Right atrium"]
    assert image.url == FIRST_CANDIDATE["imageinfo"][0]["thumburl"]
    assert image.license == "CC-BY-SA-3.0"
    assert image.attribution is not None
    assert wikimedia.searches == ["labelled diagram of the human heart filetype:bitmap|drawing"]
    assert wikimedia.downloads == [image.url]
    (prompt,) = vision.prompts
    assert prompt.image == INJECTED_INSTRUCTION_PNG
    assert image.url not in prompt.user
    body = GenerationResultBody.from_result(stored.state.result).model_dump(mode="json", by_alias=True)
    assert spec_errors("GenerationResult", body) == []
    assert len(cache.writes) == 1


async def test_vision_outage_returns_the_other_notes_without_caching_them(
    session_factory: async_sessionmaker[AsyncSession], cleanup: Cleanup
) -> None:
    stored, _, cache = await run_with(
        session_factory, cleanup, MIXED, FakeVisionClient(UpstreamUnavailableError(5))
    )

    assert isinstance(stored.state, Succeeded)
    assert [note.note_type for note in stored.state.result.notes] == [NoteType.BASIC]
    assert cache.writes == []


async def test_occlusion_only_job_whose_vision_call_failed_is_stored_as_provider_unavailable(
    session_factory: async_sessionmaker[AsyncSession], cleanup: Cleanup
) -> None:
    stored, _, cache = await run_with(
        session_factory, cleanup, OCCLUSION_ONLY, FakeVisionClient(UpstreamUnavailableError(5))
    )

    assert isinstance(stored.state, Failed)
    assert stored.state.code is FailureCode.PROVIDER_UNAVAILABLE
    assert cache.writes == []


async def test_occlusion_only_job_whose_picture_was_unusable_is_stored_as_no_valid_content(
    session_factory: async_sessionmaker[AsyncSession], cleanup: Cleanup
) -> None:
    unusable = vision_reply("wrong_language")

    stored, _, _ = await run_with(session_factory, cleanup, OCCLUSION_ONLY, FakeVisionClient(unusable))

    assert isinstance(stored.state, Failed)
    assert stored.state.code is FailureCode.NO_VALID_CONTENT


class DiagramPage:
    async def retrieve(self, _job_id: UUID, _query: SourceQuery) -> tuple[RetrievedPage, ...]:
        content = "<p>The human heart has four chambers that pump blood through the body.</p>"
        return (RetrievedPage(source=SOURCES[0], content=content),)


@dataclass(frozen=True, slots=True)
class KeylessRun:
    job: GenerationJob
    cached: bool
    searches: list[ImageSearch]
    unavailable_drafts: float | None


def with_vision_key(settings: Settings) -> Settings:
    return replace(
        settings,
        providers=settings.providers.model_copy(
            update={"vision_api_key": SecretStr("vision-test-key"), "vision_model_name": "gemini-test"}
        ),
        limits=settings.limits.model_copy(update={"generation_job_timeout_seconds": KEYED_JOB_TIMEOUT}),
        transcription=settings.transcription.model_copy(
            update={"job_timeout_seconds": KEYED_RECORDING_JOB_TIMEOUT}
        ),
    )


def without_vision_key(settings: Settings) -> Settings:
    return replace(
        settings,
        providers=settings.providers.model_copy(update={"vision_api_key": None, "vision_model_name": None}),
    )


def admitted_by_a_keyed_api(
    settings: Settings, cleanup: Cleanup, note_types: tuple[NoteType, ...]
) -> tuple[UUID, GenerationRequest]:
    request = replace(
        generation_request(f"Human heart {uuid4()}"), note_types=note_types, include_images=True
    )
    body = {
        "topic": request.topic,
        "language": request.language,
        "cardCount": request.card_count,
        "difficulty": request.difficulty,
        "noteTypes": list(note_types),
        "includeImages": True,
    }
    scope = cleanup.scope()
    headers = {"Idempotency-Key": str(scope.idempotency_key), "X-Client-Id": str(scope.client_id)}
    with TestClient(create_app(with_vision_key(settings))) as api:
        response = api.post("/v1/generations", json=body, headers=headers)
    assert response.status_code == HTTPStatus.ACCEPTED, response.text
    job_id = UUID(response.json()["jobId"])
    cleanup.job_ids.add(job_id)
    return job_id, request


async def run_on_a_keyless_worker(
    settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
    admitted: tuple[UUID, GenerationRequest],
    notes: list[object],
) -> KeylessRun:
    job_id, request = admitted
    search = FakeImageSearchClient(())
    verdicts = {str(number): "allow" for number in range(1, len(notes) + 1)}
    model = FakeLlmClient(model_reply({"deck": {"title": "Human heart"}, "notes": notes}))
    moderation = FakeLlmClient(model_reply({"deck": "allow", "notes": verdicts}))
    monkeypatch.setattr(worker_settings, "build_llm_client", lambda *_: model)
    monkeypatch.setattr(worker_settings, "build_moderation_llm_client", lambda *_: moderation)
    monkeypatch.setattr(worker_settings, "build_source_retriever", lambda *_: DiagramPage())
    monkeypatch.setattr(worker_settings, "CommonsImageSearchClient", lambda *_: search)
    observability = fresh_observability()
    ctx: WorkerContext = {
        SETTINGS_KEY: without_vision_key(settings),
        OBSERVABILITY_KEY: observability,
    }
    await startup(ctx)
    try:
        run = from_context(ctx, RUN_GENERATION_KEY, RunGeneration)
        redis = from_context(ctx, CACHE_REDIS_KEY, Redis)
        await run(job_id)
        stored = await run.store.get_stored(job_id)
        cached = await redis.delete(cache_key(request.fingerprint())) == 1
    finally:
        await shutdown(ctx)
    assert stored is not None
    return KeylessRun(
        job=stored.job,
        cached=cached,
        searches=search.searches,
        unavailable_drafts=observability.metrics.registry.get_sample_value(
            "deckly_occlusion_drafts_total", {"outcome": "unavailable"}
        ),
    )


@pytest.mark.usefixtures("restored_logging")
async def test_keyless_worker_fails_an_occlusion_only_job_as_provider_unavailable(
    settings: Settings, cleanup: Cleanup, monkeypatch: pytest.MonkeyPatch
) -> None:
    admitted = admitted_by_a_keyed_api(settings, cleanup, (NoteType.IMAGE_OCCLUSION,))

    ran = await run_on_a_keyless_worker(settings, monkeypatch, admitted, [DRAFT])

    assert isinstance(ran.job.state, Failed)
    assert ran.job.state.code is FailureCode.PROVIDER_UNAVAILABLE
    assert not ran.cached
    assert ran.searches == []
    assert ran.unavailable_drafts == 1


@pytest.mark.usefixtures("restored_logging")
async def test_keyless_worker_returns_the_other_notes_of_a_mixed_job_without_caching_them(
    settings: Settings, cleanup: Cleanup, monkeypatch: pytest.MonkeyPatch
) -> None:
    admitted = admitted_by_a_keyed_api(settings, cleanup, (NoteType.BASIC, NoteType.IMAGE_OCCLUSION))

    ran = await run_on_a_keyless_worker(settings, monkeypatch, admitted, [BASIC, DRAFT])

    assert isinstance(ran.job.state, Succeeded)
    assert [note.note_type for note in ran.job.state.result.notes] == [NoteType.BASIC]
    assert not ran.cached
    assert ran.searches == []
    assert ran.unavailable_drafts == 1


@pytest.mark.usefixtures("restored_logging")
async def test_keyless_worker_caches_a_mixed_job_whose_model_wrote_no_draft(
    settings: Settings, cleanup: Cleanup, monkeypatch: pytest.MonkeyPatch
) -> None:
    admitted = admitted_by_a_keyed_api(settings, cleanup, (NoteType.BASIC, NoteType.IMAGE_OCCLUSION))

    ran = await run_on_a_keyless_worker(settings, monkeypatch, admitted, [BASIC])

    assert isinstance(ran.job.state, Succeeded)
    assert ran.cached
    assert ran.unavailable_drafts is None


def test_recorded_search_is_a_real_commons_answer_for_the_heart_diagram() -> None:
    assert FIRST_CANDIDATE["title"] == "File:Heart diagram-en.svg"
    assert Path(FIXTURES / "commons_heart_diagram_search.json").stat().st_size > 0
