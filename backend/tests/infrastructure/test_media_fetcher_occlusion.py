import asyncio
import logging
from dataclasses import replace
from uuid import UUID

import pytest

from deckly.application.exceptions import UpstreamUnavailableError
from deckly.application.ports import ImageQuery, MissingImage, MissingImageReason
from deckly.domain.notes.image_occlusion import OcclusionDraft
from deckly.infrastructure.llm.client import LlmReply
from deckly.infrastructure.media.client import ImageCandidate, MediaUnavailableError
from deckly.infrastructure.media.fetcher import CommonsMediaFetcher
from deckly.infrastructure.media.judging import OMITTED, Ranking, Shortlist, Verdict
from deckly.infrastructure.observability.metrics import Metrics
from deckly.infrastructure.resilience import ResilientCaller
from deckly.infrastructure.vision.locator import DraftOutcome, OcclusionStage
from tests.domain.builders import basic_note, result_with
from tests.fakes import (
    MEDIA_LIMITS,
    MEDIA_POLICY,
    FakeCandidateJudge,
    FakeImageSearchClient,
    ImageOutcome,
    Judging,
    ManualTime,
    fresh_metrics,
    fresh_probe,
    hang_forever,
    sequential_job_ids,
)
from tests.occlusion import (
    USABLE_REPLY,
    FakeThumbnails,
    FakeVisionClient,
    drafts_with_outcome,
    locator_with,
    occlusion_draft,
    occlusion_stage,
    vision_reply,
)

pytestmark = pytest.mark.anyio

JOB = UUID(int=1, version=4)
NOTE = basic_note(1)
RESULT = result_with(NOTE)
NOTE_QUERY = ImageQuery(client_id=NOTE.client_id, text="stop sign")
DRAFT = occlusion_draft(1)
SECOND_DRAFT = occlusion_draft(2, terms=("Cornea", "Retina"), diagram="labelled diagram of the human eye")
SAFETY_NET_SECONDS = 10


def candidate(title: str) -> ImageCandidate:
    name = title.removeprefix("File:")
    return ImageCandidate(
        file_title=title,
        mime="image/png",
        thumbnail_url=f"https://upload.wikimedia.org/thumb/{name}/960px-{name}.png",
        thumbnail_width=960,
        thumbnail_height=640,
        license_code="cc0",
        attribution_required="false",
        restrictions="",
        description=f"Picture of {title}",
    )


def fetcher(
    *outcomes: ImageOutcome, stage: OcclusionStage | None, judge: FakeCandidateJudge | None = None
) -> CommonsMediaFetcher:
    time = ManualTime()
    return CommonsMediaFetcher(
        client=FakeImageSearchClient(*outcomes),
        caller=ResilientCaller(MEDIA_POLICY, time.breaker(), time.runtime(), probe=fresh_probe()),
        judge=judge or FakeCandidateJudge(),
        new_id=sequential_job_ids().__next__,
        limits=MEDIA_LIMITS,
        occlusion=stage,
    )


def reason_of(missing: tuple[MissingImage, ...], draft: OcclusionDraft) -> MissingImageReason | None:
    return next((item.reason for item in missing if item.client_id == draft.client_id), None)


async def test_draft_is_searched_judged_located_and_returned_as_an_occlusion_not_an_attachment() -> None:
    stage = occlusion_stage()
    judge = FakeCandidateJudge()

    fetched = await fetcher((candidate("File:Heart.svg"),), stage=stage, judge=judge).fetch(
        JOB, RESULT, (), (DRAFT,)
    )

    (occlusion,) = fetched.occlusions
    assert occlusion.client_id == DRAFT.client_id
    assert occlusion.media.url.endswith("960px-Heart.svg.png")
    assert fetched.attachments == ()
    assert fetched.missing == ()
    (shortlist,) = judge.calls[0][1]
    assert shortlist.note == DRAFT
    assert shortlist.picture == DRAFT.diagram
    assert drafts_with_outcome(stage, DraftOutcome.ATTACHED) == 1


async def test_notes_and_drafts_share_one_search_round_and_one_judge_call() -> None:
    judge = FakeCandidateJudge()
    client = FakeImageSearchClient((candidate("File:Stop.svg"),), (candidate("File:Heart.svg"),))
    time = ManualTime()
    media = CommonsMediaFetcher(
        client=client,
        caller=ResilientCaller(MEDIA_POLICY, time.breaker(), time.runtime(), probe=fresh_probe()),
        judge=judge,
        new_id=sequential_job_ids().__next__,
        limits=MEDIA_LIMITS,
        occlusion=occlusion_stage(),
    )

    fetched = await media.fetch(JOB, RESULT, (NOTE_QUERY,), (DRAFT,))

    assert [search.text for search in client.searches] == ["stop sign", DRAFT.diagram]
    assert len(judge.calls) == 1
    assert [attachment.client_id for attachment in fetched.attachments] == [NOTE.client_id]
    assert [occlusion.client_id for occlusion in fetched.occlusions] == [DRAFT.client_id]


async def test_a_picture_given_to_a_note_is_not_reused_for_a_draft() -> None:
    same = candidate("File:Heart.svg")
    fetched = await fetcher((same,), stage=occlusion_stage()).fetch(JOB, RESULT, (NOTE_QUERY,), (DRAFT,))

    assert [attachment.client_id for attachment in fetched.attachments] == [NOTE.client_id]
    assert fetched.occlusions == ()
    assert reason_of(fetched.missing, DRAFT) is MissingImageReason.REJECTED


def first_omitted(shortlists: tuple[Shortlist, ...]) -> tuple[Verdict, ...]:
    return (OMITTED, *(shortlist.images for shortlist in shortlists[1:]))


def nothing_accepted(shortlists: tuple[Shortlist, ...]) -> tuple[Ranking, ...]:
    return tuple(() for _ in shortlists)


@pytest.mark.parametrize(
    ("outcomes", "judge", "outcome", "reason"),
    [
        ((), None, DraftOutcome.NO_HIT, MissingImageReason.REJECTED),
        ((candidate("File:Heart.svg"),), nothing_accepted, DraftOutcome.NO_HIT, MissingImageReason.REJECTED),
        (MediaUnavailableError("down"), None, DraftOutcome.SEARCH_FAILED, MissingImageReason.FAILED),
        ((candidate("File:Heart.svg"),), first_omitted, DraftOutcome.JUDGE_FAILED, MissingImageReason.FAILED),
    ],
    ids=["no search hit", "judge accepted nothing", "search failed", "judge omitted the draft"],
)
async def test_draft_that_never_reaches_vision_is_classified(
    outcomes: ImageOutcome,
    judge: Judging | None,
    outcome: DraftOutcome,
    reason: MissingImageReason,
) -> None:
    vision = FakeVisionClient()
    stage = occlusion_stage(locator_with(vision))
    judging = None if judge is None else FakeCandidateJudge(judge)

    fetched = await fetcher(outcomes, stage=stage, judge=judging).fetch(JOB, result_with(), (), (DRAFT,))

    assert fetched.occlusions == ()
    assert reason_of(fetched.missing, DRAFT) is reason
    assert drafts_with_outcome(stage, outcome) == 1
    assert vision.prompts == []


@pytest.mark.parametrize(
    ("reply", "outcome", "reason"),
    [
        (vision_reply("wrong_language"), DraftOutcome.UNUSABLE, MissingImageReason.REJECTED),
        (vision_reply("usable"), DraftOutcome.NO_VALID_BOX, MissingImageReason.REJECTED),
        (UpstreamUnavailableError(5), DraftOutcome.VISION_FAILED, MissingImageReason.FAILED),
    ],
    ids=["unusable", "no valid box", "vision failed"],
)
async def test_vision_outcome_maps_to_rejected_or_failed(
    reply: LlmReply | Exception, outcome: DraftOutcome, reason: MissingImageReason
) -> None:
    stage = occlusion_stage(locator_with(FakeVisionClient(reply)))

    fetched = await fetcher((candidate("File:Heart.svg"),), stage=stage).fetch(
        JOB, result_with(), (), (DRAFT,)
    )

    assert reason_of(fetched.missing, DRAFT) is reason
    assert drafts_with_outcome(stage, outcome) == 1


async def test_download_failure_is_failed() -> None:
    stage = occlusion_stage(locator_with(thumbnails=FakeThumbnails(MediaUnavailableError("503"))))

    fetched = await fetcher((candidate("File:Heart.svg"),), stage=stage).fetch(
        JOB, result_with(), (), (DRAFT,)
    )

    assert reason_of(fetched.missing, DRAFT) is MissingImageReason.FAILED
    assert drafts_with_outcome(stage, DraftOutcome.DOWNLOAD_FAILED) == 1


async def test_drafts_still_locating_at_the_phase_deadline_are_failed_and_finished_ones_kept() -> None:
    async def hang() -> LlmReply:
        await hang_forever()
        return USABLE_REPLY

    vision = FakeVisionClient(USABLE_REPLY, hang)
    stage = occlusion_stage(locator_with(vision), deadline_seconds=0.05)
    media = fetcher((candidate("File:Heart.svg"),), (candidate("File:Eye.svg"),), stage=stage)

    async with asyncio.timeout(SAFETY_NET_SECONDS):
        fetched = await media.fetch(JOB, result_with(), (), (DRAFT, SECOND_DRAFT))

    assert [occlusion.client_id for occlusion in fetched.occlusions] == [DRAFT.client_id]
    assert reason_of(fetched.missing, SECOND_DRAFT) is MissingImageReason.FAILED
    assert drafts_with_outcome(stage, DraftOutcome.DEADLINE) == 1


async def test_drafts_over_the_per_job_cap_are_never_searched() -> None:
    client_outcomes = (candidate("File:Heart.svg"),)
    stage = occlusion_stage(max_drafts=1)
    media = fetcher(client_outcomes, stage=stage)

    fetched = await media.fetch(JOB, result_with(), (), (DRAFT, SECOND_DRAFT))

    assert isinstance(media.client, FakeImageSearchClient)
    assert [search.text for search in media.client.searches] == [DRAFT.diagram]
    assert reason_of(fetched.missing, SECOND_DRAFT) is MissingImageReason.FAILED


def unavailable_drafts(metrics: Metrics, outcome: DraftOutcome = DraftOutcome.UNAVAILABLE) -> float:
    value = metrics.registry.get_sample_value("deckly_occlusion_drafts_total", {"outcome": outcome})
    return 0.0 if value is None else value


async def test_without_a_vision_provider_every_draft_is_failed_and_nothing_is_searched() -> None:
    media = fetcher((candidate("File:Heart.svg"),), stage=None)

    fetched = await media.fetch(JOB, result_with(), (), (DRAFT,))

    assert isinstance(media.client, FakeImageSearchClient)
    assert media.client.searches == []
    assert fetched.missing == (MissingImage(client_id=DRAFT.client_id, reason=MissingImageReason.FAILED),)


async def test_drafts_without_a_vision_provider_are_counted_and_logged_apart_from_a_vision_outage(
    caplog: pytest.LogCaptureFixture,
) -> None:
    metrics = fresh_metrics()
    media = replace(fetcher((candidate("File:Stop.svg"),), stage=None), metrics=metrics)

    fetched = await media.fetch(JOB, RESULT, (NOTE_QUERY,), (DRAFT, SECOND_DRAFT))

    assert [attachment.client_id for attachment in fetched.attachments] == [NOTE.client_id]
    assert unavailable_drafts(metrics) == 2
    assert unavailable_drafts(metrics, DraftOutcome.VISION_FAILED) == 0
    [record] = [record for record in caplog.records if record.message == "occlusion_unavailable"]
    assert record.levelno == logging.WARNING
    assert record.__dict__["occlusion_drafts"] == 2
    assert record.__dict__["outcome"] is DraftOutcome.UNAVAILABLE


async def test_keyless_request_without_drafts_counts_and_logs_nothing(
    caplog: pytest.LogCaptureFixture,
) -> None:
    metrics = fresh_metrics()
    media = replace(fetcher((candidate("File:Stop.svg"),), stage=None), metrics=metrics)

    await media.fetch(JOB, RESULT, (NOTE_QUERY,), ())

    assert unavailable_drafts(metrics) == 0
    assert [record for record in caplog.records if record.message == "occlusion_unavailable"] == []


async def test_closing_the_fetcher_closes_the_occlusion_clients() -> None:
    vision = FakeVisionClient()
    thumbnails = FakeThumbnails()

    await fetcher((), stage=occlusion_stage(locator_with(vision, thumbnails))).aclose()

    assert vision.closed
    assert thumbnails.closed


async def test_request_without_drafts_records_no_draft_outcome() -> None:
    stage = occlusion_stage()

    await fetcher((candidate("File:Stop.svg"),), stage=stage).fetch(JOB, RESULT, (NOTE_QUERY,))

    assert all(drafts_with_outcome(stage, outcome) == 0 for outcome in DraftOutcome)
