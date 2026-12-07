from dataclasses import replace
from uuid import UUID

import pytest

from deckly.application.exceptions import IdempotencyKeyConflictError, UpstreamUnavailableError
from deckly.application.ports import LocatedOcclusion, MissingImage, MissingImageReason
from deckly.domain.deck import GenerationResult
from deckly.domain.exceptions import InvalidGenerationRequestError
from deckly.domain.generation import GenerationRequest
from deckly.domain.job import Failed, FailureCode, JobStage, Succeeded
from deckly.domain.media import MediaKind
from deckly.domain.notes.image_occlusion import ImageOcclusionFields, OcclusionDraft, OcclusionRegion
from deckly.domain.notes.note_type import NoteType
from tests.domain.builders import result_with
from tests.fakes import ADDRESS, GENERATED, Harness, generation_request, scope
from tests.occlusion import diagram_image, occlusion_draft

pytestmark = pytest.mark.anyio

OCCLUSION_ONLY = replace(generation_request(), note_types=(NoteType.IMAGE_OCCLUSION,), include_images=True)
MIXED = replace(
    generation_request(), note_types=(NoteType.BASIC, NoteType.IMAGE_OCCLUSION), include_images=True
)
FIRST = occlusion_draft(1)
SECOND = occlusion_draft(2, terms=("Cornea", "Retina"), diagram="labelled diagram of the human eye")
REGIONS = (
    OcclusionRegion(ordinal=1, x=0.1, y=0.1, width=0.1, height=0.05, label="Aorta"),
    OcclusionRegion(ordinal=2, x=0.5, y=0.6, width=0.2, height=0.05, label="Right atrium"),
)


def located(draft: OcclusionDraft, number: int = 1) -> LocatedOcclusion:
    return LocatedOcclusion(client_id=draft.client_id, media=diagram_image(number), regions=REGIONS)


def missing(draft: OcclusionDraft, reason: MissingImageReason) -> MissingImage:
    return MissingImage(client_id=draft.client_id, reason=reason)


def occlusion_harness(*drafts: OcclusionDraft, notes: GenerationResult | None = None) -> Harness:
    harness = Harness(occlusion_enabled=True)
    harness.providers.result = result_with() if notes is None else notes
    harness.providers.image_queries = ()
    harness.providers.drafts = drafts
    return harness


async def run(harness: Harness, request: GenerationRequest, client: int = 1) -> UUID:
    created = await harness.create(request, scope(client, key=client), ADDRESS)
    await harness.run(created.job.job_id)
    return created.job.job_id


async def succeeded(harness: Harness, job_id: UUID) -> GenerationResult:
    job = await harness.get(job_id)
    assert isinstance(job.state, Succeeded), job.state
    return job.state.result


async def failure_of(harness: Harness, job_id: UUID) -> FailureCode:
    job = await harness.get(job_id)
    assert isinstance(job.state, Failed), job.state
    return job.state.code


async def test_located_draft_becomes_an_occlusion_note_on_its_own_image_and_is_cached() -> None:
    harness = occlusion_harness(replace(FIRST, extra="The heart has four chambers."))
    harness.providers.occlusions = (located(FIRST),)

    result = await succeeded(harness, await run(harness, OCCLUSION_ONLY))

    (note,) = result.notes
    assert note.client_id == FIRST.client_id
    assert isinstance(note.fields, ImageOcclusionFields)
    assert note.fields.image_id == str(diagram_image().media_id)
    assert note.fields.regions == REGIONS
    assert note.fields.extra == "The heart has four chambers."
    assert note.media == (diagram_image(),)
    assert note.sources == FIRST.sources
    assert len(harness.cache.writes) == 1


async def test_drafts_reach_the_media_stage_after_screening() -> None:
    harness = occlusion_harness(FIRST, SECOND)
    harness.providers.unsafe_drafts = {SECOND.client_id}
    harness.providers.occlusions = (located(FIRST),)

    await run(harness, OCCLUSION_ONLY)

    assert harness.providers.fetched_drafts == [(FIRST,)]


async def test_failed_draft_keeps_the_result_out_of_the_cache_even_though_it_never_becomes_a_note() -> None:
    harness = occlusion_harness(FIRST, SECOND, notes=GENERATED)
    harness.providers.occlusions = (located(FIRST),)
    harness.providers.missing = (missing(SECOND, MissingImageReason.FAILED),)

    result = await succeeded(harness, await run(harness, MIXED))

    assert SECOND.client_id not in {note.client_id for note in result.notes}
    assert harness.cache.writes == []


async def test_rejected_draft_does_not_keep_the_result_out_of_the_cache() -> None:
    harness = occlusion_harness(FIRST, SECOND, notes=GENERATED)
    harness.providers.occlusions = (located(FIRST),)
    harness.providers.missing = (missing(SECOND, MissingImageReason.REJECTED),)

    await run(harness, MIXED)

    assert len(harness.cache.writes) == 1


async def test_occlusion_notes_follow_the_other_notes() -> None:
    harness = occlusion_harness(FIRST, notes=GENERATED)
    harness.providers.occlusions = (located(FIRST),)

    result = await succeeded(harness, await run(harness, MIXED))

    assert [note.note_type for note in result.notes] == [NoteType.BASIC] * 3 + [NoteType.IMAGE_OCCLUSION]


async def test_occlusion_only_request_whose_drafts_were_all_rejected_ends_no_valid_content() -> None:
    harness = occlusion_harness(FIRST, SECOND)
    harness.providers.missing = (
        missing(FIRST, MissingImageReason.REJECTED),
        missing(SECOND, MissingImageReason.REJECTED),
    )

    job_id = await run(harness, OCCLUSION_ONLY)

    assert await failure_of(harness, job_id) is FailureCode.NO_VALID_CONTENT
    assert harness.providers.calls[-1] is JobStage.FETCHING_MEDIA
    assert harness.cache.writes == []


async def test_occlusion_only_request_with_any_failed_draft_ends_provider_unavailable() -> None:
    harness = occlusion_harness(FIRST, SECOND)
    harness.providers.missing = (
        missing(FIRST, MissingImageReason.REJECTED),
        missing(SECOND, MissingImageReason.FAILED),
    )

    job_id = await run(harness, OCCLUSION_ONLY)

    assert await failure_of(harness, job_id) is FailureCode.PROVIDER_UNAVAILABLE
    assert harness.cache.writes == []


@pytest.mark.parametrize(
    "error", [UpstreamUnavailableError(3), RuntimeError("media adapter bug")], ids=["outage", "unexpected"]
)
async def test_occlusion_only_request_whose_media_stage_raised_ends_provider_unavailable(
    error: Exception,
) -> None:
    harness = occlusion_harness(FIRST)
    harness.providers.failures[JobStage.FETCHING_MEDIA] = error

    job_id = await run(harness, OCCLUSION_ONLY)

    assert await failure_of(harness, job_id) is FailureCode.PROVIDER_UNAVAILABLE


async def test_mixed_request_whose_drafts_all_fail_still_returns_its_other_notes_uncached() -> None:
    harness = occlusion_harness(FIRST, notes=GENERATED)
    harness.providers.missing = (missing(FIRST, MissingImageReason.FAILED),)

    result = await succeeded(harness, await run(harness, MIXED))

    assert result == GENERATED
    assert harness.cache.writes == []


async def test_draft_blocked_by_screening_fails_an_occlusion_only_job_before_the_media_stage() -> None:
    harness = occlusion_harness(FIRST)
    harness.providers.unsafe_drafts = {FIRST.client_id}

    job_id = await run(harness, OCCLUSION_ONLY)

    assert await failure_of(harness, job_id) is FailureCode.NO_VALID_CONTENT
    assert JobStage.FETCHING_MEDIA not in harness.providers.calls


async def test_located_draft_that_fails_note_validation_is_dropped_as_a_rejection() -> None:
    audio = replace(diagram_image(), kind=MediaKind.AUDIO, alt=None)
    harness = occlusion_harness(FIRST)
    harness.providers.occlusions = (
        LocatedOcclusion(client_id=FIRST.client_id, media=audio, regions=REGIONS),
    )

    job_id = await run(harness, OCCLUSION_ONLY)

    assert await failure_of(harness, job_id) is FailureCode.NO_VALID_CONTENT


async def test_occlusion_located_for_an_unknown_draft_is_ignored() -> None:
    harness = occlusion_harness(FIRST, notes=GENERATED)
    harness.providers.occlusions = (located(SECOND),)

    result = await succeeded(harness, await run(harness, MIXED))

    assert result == GENERATED


async def test_request_without_drafts_still_fails_before_media_when_screening_drops_every_note() -> None:
    harness = Harness()
    harness.providers.unsafe_notes = {note.client_id for note in GENERATED.notes}

    job_id = await run(harness, replace(generation_request(), include_images=True))

    assert await failure_of(harness, job_id) is FailureCode.NO_VALID_CONTENT
    assert JobStage.FETCHING_MEDIA not in harness.providers.calls
    assert harness.providers.fetched_drafts == []


async def test_server_without_a_vision_provider_refuses_image_occlusion_before_the_key_is_looked_up() -> None:
    harness = Harness(occlusion_enabled=False)

    with pytest.raises(InvalidGenerationRequestError, match="no vision provider"):
        await harness.create(MIXED, scope(), ADDRESS)

    assert harness.store.jobs == {}
    assert not harness.quota.used_by_client
    assert harness.moderator.screened == []


async def test_replaying_an_occlusion_request_after_vision_was_switched_off_is_refused() -> None:
    enabled = Harness(occlusion_enabled=True)
    await enabled.create(MIXED, scope(), ADDRESS)
    disabled = Harness(enabled.store, enabled.queue, occlusion_enabled=False)

    with pytest.raises(InvalidGenerationRequestError):
        await disabled.create(MIXED, scope(), ADDRESS)


async def test_reusing_an_occlusion_request_key_for_another_request_is_a_conflict() -> None:
    harness = Harness(occlusion_enabled=True)
    await harness.create(MIXED, scope(), ADDRESS)

    with pytest.raises(IdempotencyKeyConflictError):
        await harness.create(generation_request(), scope(), ADDRESS)


async def test_server_with_a_vision_provider_queues_image_occlusion() -> None:
    harness = Harness(occlusion_enabled=True)

    created = await harness.create(OCCLUSION_ONLY, scope(), ADDRESS)

    assert harness.store.requests[created.job.job_id] == OCCLUSION_ONLY
    assert harness.queue.enqueued
