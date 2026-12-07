import json
from dataclasses import replace
from pathlib import Path
from uuid import uuid4

import httpx2
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from deckly.application.exceptions import UpstreamUnavailableError
from deckly.application.pipeline import RunGeneration
from deckly.domain.generation import GenerationRequest
from deckly.domain.job import Failed, FailureCode, GenerationJob, Succeeded
from deckly.domain.notes.image_occlusion import ImageOcclusionFields
from deckly.domain.notes.note_type import NoteType
from deckly.infrastructure.card_generator.generator import LlmCardGenerator
from deckly.infrastructure.card_generator.note_types import NOTE_TYPE_HANDLERS, OcclusionDraftHandler
from deckly.infrastructure.clock import utc_now
from deckly.infrastructure.job_store import PostgresJobStore
from deckly.infrastructure.media.client import MediaEndpoint
from deckly.infrastructure.media.commons_client import CommonsImageSearchClient
from deckly.infrastructure.media.fetcher import CommonsMediaFetcher
from deckly.infrastructure.media.thumbnail import CommonsThumbnailClient, ThumbnailEndpoint
from deckly.infrastructure.resilience import ResilientCaller
from deckly.infrastructure.vision.locator import OcclusionLocator, OcclusionStage
from deckly.transport.results import GenerationResultBody
from tests.domain.builders import T0
from tests.fakes import (
    MEDIA_LIMITS,
    MEDIA_POLICY,
    FakeCandidateJudge,
    FakeDocuments,
    FakeLlmClient,
    FakeProviders,
    InMemoryResultCache,
    ManualTime,
    fresh_metrics,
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


def test_recorded_search_is_a_real_commons_answer_for_the_heart_diagram() -> None:
    assert FIRST_CANDIDATE["title"] == "File:Heart diagram-en.svg"
    assert Path(FIXTURES / "commons_heart_diagram_search.json").stat().st_size > 0
