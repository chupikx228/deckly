import asyncio
import logging
from collections import Counter
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from uuid import UUID

from deckly.application.exceptions import UpstreamUnavailableError
from deckly.application.ports import (
    FetchedMedia,
    ImageQuery,
    LocatedOcclusion,
    MissingImage,
    MissingImageReason,
    NoteMedia,
)
from deckly.domain.deck import Deck, GenerationResult
from deckly.domain.media import Media
from deckly.domain.notes.image_occlusion import OcclusionDraft
from deckly.domain.notes.note import Note
from deckly.infrastructure.media.client import ImageCandidate, ImageSearch, ImageSearchClient, MediaError
from deckly.infrastructure.media.judging import CandidateJudge, Omitted, Shortlist, ShortlistedImage, Verdict
from deckly.infrastructure.media.licensing import licensed_image
from deckly.infrastructure.observability.metrics import Metrics
from deckly.infrastructure.resilience import CallSize, ResilientCaller
from deckly.infrastructure.vision.locator import (
    FAILED_DRAFT_OUTCOMES,
    DraftOutcome,
    LocatedDraft,
    OcclusionStage,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class MediaLimits:
    max_images: int
    candidates_per_query: int
    thumbnail_width: int
    max_concurrency: int
    deadline_seconds: float
    judged_candidates_per_note: int


@dataclass(frozen=True, slots=True)
class SearchOutcome:
    query: ImageQuery
    candidates: tuple[ImageCandidate, ...] = ()
    failure: str | None = None


@dataclass(frozen=True, slots=True)
class SearchRound:
    outcomes: tuple[SearchOutcome, ...]
    abandoned: tuple[ImageQuery, ...]
    deadline_reached: bool


def one_query_per_note(queries: Iterable[ImageQuery], limit: int) -> tuple[ImageQuery, ...]:
    by_note: dict[UUID, ImageQuery] = {}
    for query in queries:
        by_note.setdefault(query.client_id, query)
    return tuple(by_note.values())[:limit]


def chosen(shortlists: Iterable[Shortlist], verdicts: Iterable[Verdict]) -> tuple[NoteMedia, ...]:
    used: set[str] = set()
    attachments: list[NoteMedia] = []
    for shortlist, verdict in zip(shortlists, verdicts, strict=True):
        if isinstance(verdict, Omitted):
            continue
        image = next((image for image in verdict if image.candidate.file_title not in used), None)
        if image is None:
            continue
        used.add(image.candidate.file_title)
        attachments.append(NoteMedia(client_id=shortlist.note.client_id, media=image.media))
    return tuple(attachments)


def omitted_notes(shortlists: Iterable[Shortlist], verdicts: Iterable[Verdict]) -> frozenset[UUID]:
    return frozenset(
        shortlist.note.client_id
        for shortlist, verdict in zip(shortlists, verdicts, strict=True)
        if isinstance(verdict, Omitted)
    )


def finished_outcome[T](task: asyncio.Task[T]) -> T | None:
    if not task.done() or task.cancelled() or task.exception() is not None:
        return None
    return task.result()


def draft_queries(drafts: tuple[OcclusionDraft, ...]) -> tuple[ImageQuery, ...]:
    return tuple(ImageQuery(client_id=draft.client_id, text=draft.diagram) for draft in drafts)


def searched_for(searched: SearchRound, client_ids: frozenset[UUID]) -> SearchRound:
    return SearchRound(
        outcomes=tuple(outcome for outcome in searched.outcomes if outcome.query.client_id in client_ids),
        abandoned=tuple(query for query in searched.abandoned if query.client_id in client_ids),
        deadline_reached=searched.deadline_reached,
    )


def unlocated_outcome(
    draft: OcclusionDraft, searched: SearchRound, picked: frozenset[UUID], omitted: frozenset[UUID]
) -> DraftOutcome | None:
    if any(query.client_id == draft.client_id for query in searched.abandoned):
        return DraftOutcome.DEADLINE
    failed = any(
        outcome.query.client_id == draft.client_id and outcome.failure is not None
        for outcome in searched.outcomes
    )
    if failed:
        return DraftOutcome.SEARCH_FAILED
    if draft.client_id in omitted:
        return DraftOutcome.JUDGE_FAILED
    if draft.client_id not in picked:
        return DraftOutcome.NO_HIT
    return None


def missing_draft(client_id: UUID, outcome: DraftOutcome) -> MissingImage:
    reason = MissingImageReason.FAILED if outcome in FAILED_DRAFT_OUTCOMES else MissingImageReason.REJECTED
    return MissingImage(client_id=client_id, reason=reason)


@dataclass(frozen=True, slots=True)
class DraftSearch:
    searched: SearchRound
    picks: tuple[NoteMedia, ...]
    omitted: frozenset[UUID]


@dataclass(frozen=True, slots=True)
class Occluded:
    occlusions: tuple[LocatedOcclusion, ...] = ()
    missing: tuple[MissingImage, ...] = ()


def missing_images(
    searched: SearchRound, attachments: Iterable[NoteMedia], omitted: frozenset[UUID]
) -> tuple[MissingImage, ...]:
    attached = {attachment.client_id for attachment in attachments}
    missing = [
        MissingImage(
            client_id=outcome.query.client_id,
            reason=(
                MissingImageReason.FAILED
                if outcome.failure is not None or outcome.query.client_id in omitted
                else MissingImageReason.REJECTED
            ),
        )
        for outcome in searched.outcomes
        if outcome.query.client_id not in attached
    ]
    missing.extend(
        MissingImage(client_id=query.client_id, reason=MissingImageReason.FAILED)
        for query in searched.abandoned
    )
    return tuple(missing)


@dataclass(frozen=True, slots=True)
class CommonsMediaFetcher:
    client: ImageSearchClient
    caller: ResilientCaller
    judge: CandidateJudge
    new_id: Callable[[], UUID]
    limits: MediaLimits
    occlusion: OcclusionStage | None = None
    metrics: Metrics | None = None

    async def fetch(
        self,
        _job_id: UUID,
        result: GenerationResult,
        queries: tuple[ImageQuery, ...],
        drafts: tuple[OcclusionDraft, ...] = (),
    ) -> FetchedMedia:
        notes = {note.client_id: note for note in result.notes}
        illustrable = (query for query in queries if query.client_id in notes)
        located = self._locatable(drafts)
        note_queries = one_query_per_note(illustrable, self.limits.max_images)
        searched = await self._search_all((*note_queries, *draft_queries(located)))
        subjects: dict[UUID, Note | OcclusionDraft] = {
            **notes,
            **{draft.client_id: draft for draft in located},
        }
        shortlists = self._shortlist(searched.outcomes, subjects)
        verdicts = await self.judge.rank(result.deck, shortlists) if shortlists else ()
        picks = chosen(shortlists, verdicts)
        draft_ids = frozenset(draft.client_id for draft in located)
        attachments = tuple(pick for pick in picks if pick.client_id not in draft_ids)
        omitted = omitted_notes(shortlists, verdicts)
        found = DraftSearch(searched=searched_for(searched, draft_ids), picks=picks, omitted=omitted)
        occluded = await self._occlude(result.deck, located, found)
        left_out = DraftOutcome.UNAVAILABLE if self.occlusion is None else DraftOutcome.VISION_FAILED
        unlocatable = tuple(
            missing_draft(draft.client_id, left_out) for draft in drafts if draft not in located
        )
        failures = Counter(outcome.failure for outcome in searched.outcomes if outcome.failure is not None)
        logger.log(
            logging.WARNING if failures or searched.deadline_reached else logging.INFO,
            "media_fetched",
            extra={
                "image_queries": len(queries),
                "searched": len(searched.outcomes),
                "shortlisted": len(shortlists),
                "attached": len(attachments),
                "failed_searches": dict(failures),
                "deadline_reached": searched.deadline_reached,
            },
        )
        note_ids = frozenset(notes)
        return FetchedMedia(
            attachments=attachments,
            missing=(
                *missing_images(searched_for(searched, note_ids), attachments, omitted),
                *occluded.missing,
                *unlocatable,
            ),
            occlusions=occluded.occlusions,
        )

    async def aclose(self) -> None:
        try:
            await self.client.aclose()
        finally:
            if self.occlusion is not None:
                await self.occlusion.locator.aclose()

    def _locatable(self, drafts: tuple[OcclusionDraft, ...]) -> tuple[OcclusionDraft, ...]:
        if self.occlusion is None:
            if drafts:
                self._report_unavailable(len(drafts))
            return ()
        return drafts[: self.occlusion.max_drafts]

    def _report_unavailable(self, drafts: int) -> None:
        logger.warning(
            "occlusion_unavailable",
            extra={"occlusion_drafts": drafts, "outcome": DraftOutcome.UNAVAILABLE},
        )
        if self.metrics is not None:
            self.metrics.occlusion_drafts.labels(outcome=DraftOutcome.UNAVAILABLE).inc(drafts)

    async def _occlude(self, deck: Deck, drafts: tuple[OcclusionDraft, ...], found: DraftSearch) -> Occluded:
        if self.occlusion is None or not drafts:
            return Occluded()
        images = {pick.client_id: pick.media for pick in found.picks}
        outcomes: dict[UUID, DraftOutcome] = {}
        pending: list[tuple[OcclusionDraft, Media]] = []
        for draft in drafts:
            unlocated = unlocated_outcome(draft, found.searched, frozenset(images), found.omitted)
            if unlocated is None:
                pending.append((draft, images[draft.client_id]))
            else:
                outcomes[draft.client_id] = unlocated
        located = await self._locate_all(deck, tuple(pending), self.occlusion)
        for draft, _ in pending:
            outcomes[draft.client_id] = located[draft.client_id].outcome
        self.occlusion.record(tuple(outcomes[draft.client_id] for draft in drafts))
        logger.info(
            "occlusion_drafts_located",
            extra={"occlusion_drafts": len(drafts), "outcomes": dict(Counter(outcomes.values()))},
        )
        return Occluded(
            occlusions=tuple(
                occlusion for draft in located.values() if (occlusion := draft.occlusion) is not None
            ),
            missing=tuple(
                missing_draft(client_id, outcome)
                for client_id, outcome in outcomes.items()
                if outcome is not DraftOutcome.ATTACHED
            ),
        )

    async def _locate_all(
        self, deck: Deck, pending: tuple[tuple[OcclusionDraft, Media], ...], stage: OcclusionStage
    ) -> dict[UUID, LocatedDraft]:
        tasks: list[asyncio.Task[LocatedDraft]] = []
        try:
            async with asyncio.timeout(stage.deadline_seconds), asyncio.TaskGroup() as group:
                tasks.extend(
                    group.create_task(stage.locator.locate(deck, draft, media)) for draft, media in pending
                )
        except TimeoutError:
            logger.warning("occlusion_deadline_reached", extra={"deadline_seconds": stage.deadline_seconds})
        settled = (finished_outcome(task) for task in tasks)
        return {
            draft.client_id: LocatedDraft(outcome=DraftOutcome.DEADLINE) if located is None else located
            for (draft, _), located in zip(pending, settled, strict=True)
        }

    async def _search_all(self, queries: tuple[ImageQuery, ...]) -> SearchRound:
        gate = asyncio.Semaphore(self.limits.max_concurrency)
        tasks: list[asyncio.Task[SearchOutcome]] = []
        deadline_reached = False
        try:
            async with asyncio.timeout(self.limits.deadline_seconds), asyncio.TaskGroup() as group:
                tasks.extend(group.create_task(self._search(query, gate)) for query in queries)
        except TimeoutError:
            deadline_reached = True
        settled = tuple((query, finished_outcome(task)) for query, task in zip(queries, tasks, strict=True))
        return SearchRound(
            outcomes=tuple(outcome for _, outcome in settled if outcome is not None),
            abandoned=tuple(query for query, outcome in settled if outcome is None),
            deadline_reached=deadline_reached,
        )

    async def _search(self, query: ImageQuery, gate: asyncio.Semaphore) -> SearchOutcome:
        search = ImageSearch(
            text=query.text,
            max_candidates=self.limits.candidates_per_query,
            thumbnail_width=self.limits.thumbnail_width,
        )
        async with gate:
            try:
                candidates = await self.caller.call(lambda: self.client.search(search), size=CallSize.TYPICAL)
            except (UpstreamUnavailableError, MediaError) as error:
                return SearchOutcome(query=query, failure=type(error).__name__)
        return SearchOutcome(query=query, candidates=candidates)

    def _shortlist(
        self, outcomes: Iterable[SearchOutcome], notes: Mapping[UUID, Note | OcclusionDraft]
    ) -> tuple[Shortlist, ...]:
        shortlists: list[Shortlist] = []
        for outcome in outcomes:
            images = self._licensed(outcome.candidates)
            if images:
                note = notes[outcome.query.client_id]
                shortlists.append(Shortlist(note=note, picture=outcome.query.text, images=images))
        return tuple(shortlists)

    def _licensed(self, candidates: Iterable[ImageCandidate]) -> tuple[ShortlistedImage, ...]:
        seen: set[str] = set()
        images: list[ShortlistedImage] = []
        for candidate in candidates:
            if len(images) == self.limits.judged_candidates_per_note:
                break
            if candidate.file_title in seen:
                continue
            media = licensed_image(candidate, self.new_id)
            if media is not None:
                seen.add(candidate.file_title)
                images.append(ShortlistedImage(candidate=candidate, media=media))
        return tuple(images)
