import logging
from dataclasses import dataclass
from enum import StrEnum
from typing import Protocol

from deckly.application.exceptions import UpstreamUnavailableError
from deckly.application.ports import LocatedOcclusion
from deckly.domain.deck import Deck
from deckly.domain.media import Media
from deckly.domain.notes.image_occlusion import OcclusionDraft
from deckly.infrastructure.llm.client import LlmError
from deckly.infrastructure.media.client import MediaError, MediaRejectedError
from deckly.infrastructure.media.thumbnail import Thumbnail
from deckly.infrastructure.observability.metrics import Metrics
from deckly.infrastructure.resilience import CallSize, ResilientCaller
from deckly.infrastructure.vision.boxes import MAX_REGIONS, UnreadableVisionReplyError, vision_outcome
from deckly.infrastructure.vision.client import VisionClient
from deckly.infrastructure.vision.prompt import VisionVerdict, build_vision_prompt

logger = logging.getLogger(__name__)


class DraftOutcome(StrEnum):
    ATTACHED = "attached"
    NO_HIT = "no_hit"
    IMAGE_REJECTED = "image_rejected"
    UNUSABLE = "unusable"
    NO_VALID_BOX = "no_valid_box"
    SEARCH_FAILED = "search_failed"
    JUDGE_FAILED = "judge_failed"
    DOWNLOAD_FAILED = "download_failed"
    VISION_FAILED = "vision_failed"
    UNAVAILABLE = "unavailable"
    DEADLINE = "deadline"


FAILED_DRAFT_OUTCOMES = frozenset(
    {
        DraftOutcome.SEARCH_FAILED,
        DraftOutcome.JUDGE_FAILED,
        DraftOutcome.DOWNLOAD_FAILED,
        DraftOutcome.VISION_FAILED,
        DraftOutcome.UNAVAILABLE,
        DraftOutcome.DEADLINE,
    }
)


@dataclass(frozen=True, slots=True)
class LocatedDraft:
    outcome: DraftOutcome
    occlusion: LocatedOcclusion | None = None


class ThumbnailSource(Protocol):
    async def download(self, url: str) -> Thumbnail: ...

    async def aclose(self) -> None: ...


@dataclass(frozen=True, slots=True)
class OcclusionLocator:
    thumbnails: ThumbnailSource
    download_caller: ResilientCaller
    vision: VisionClient

    async def locate(self, deck: Deck, draft: OcclusionDraft, media: Media) -> LocatedDraft:
        try:
            thumbnail = await self.download_caller.call(
                lambda: self.thumbnails.download(media.url), size=CallSize.TYPICAL
            )
        except MediaRejectedError as error:
            return self._finish(draft, DraftOutcome.IMAGE_REJECTED, error=error)
        except (UpstreamUnavailableError, MediaError) as error:
            return self._finish(draft, DraftOutcome.DOWNLOAD_FAILED, error=error)
        try:
            reply = await self.vision.locate(build_vision_prompt(deck, draft, thumbnail))
            outcome = vision_outcome(reply, draft)
        except (UpstreamUnavailableError, LlmError, UnreadableVisionReplyError) as error:
            return self._finish(draft, DraftOutcome.VISION_FAILED, error=error)
        if outcome.verdict is not VisionVerdict.USABLE or len(outcome.regions) > MAX_REGIONS:
            return self._finish(draft, DraftOutcome.UNUSABLE, verdict=outcome.verdict)
        if not outcome.regions:
            return self._finish(draft, DraftOutcome.NO_VALID_BOX, verdict=outcome.verdict)
        located = LocatedOcclusion(client_id=draft.client_id, media=media, regions=outcome.regions)
        return LocatedDraft(outcome=DraftOutcome.ATTACHED, occlusion=located)

    async def aclose(self) -> None:
        try:
            await self.thumbnails.aclose()
        finally:
            await self.vision.aclose()

    def _finish(
        self,
        draft: OcclusionDraft,
        outcome: DraftOutcome,
        *,
        error: Exception | None = None,
        verdict: VisionVerdict | None = None,
    ) -> LocatedDraft:
        extra: dict[str, object] = {"client_id": str(draft.client_id), "outcome": outcome}
        if error is not None:
            extra["error"] = type(error).__name__
        if verdict is not None:
            extra["verdict"] = verdict
        level = logging.WARNING if outcome in FAILED_DRAFT_OUTCOMES else logging.INFO
        logger.log(level, "occlusion_draft_not_located", extra=extra)
        return LocatedDraft(outcome=outcome)


@dataclass(frozen=True, slots=True)
class OcclusionStage:
    locator: OcclusionLocator
    max_drafts: int
    deadline_seconds: float
    metrics: Metrics

    def record(self, outcomes: tuple[DraftOutcome, ...]) -> None:
        for outcome in outcomes:
            self.metrics.occlusion_drafts.labels(outcome=outcome).inc()
