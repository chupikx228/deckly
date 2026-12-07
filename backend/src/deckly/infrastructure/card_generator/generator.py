import logging
from collections import Counter
from collections.abc import Callable, Collection, Hashable, Mapping
from dataclasses import dataclass, replace
from enum import StrEnum
from uuid import UUID

from deckly.application.ports import GeneratedCards, ImageQuery, SourceMaterial
from deckly.domain.deck import GenerationResult
from deckly.domain.exceptions import InvariantViolationError, MissingSourceError
from deckly.domain.generation import GenerationRequest
from deckly.domain.notes.fields import NoteFields
from deckly.domain.notes.image_occlusion import OcclusionDraft
from deckly.domain.notes.note import Note
from deckly.domain.notes.note_type import NoteType
from deckly.domain.source import Source
from deckly.domain.text import is_blank, strip_unstorable
from deckly.infrastructure.card_generator.deck import repair_deck
from deckly.infrastructure.card_generator.extraction import EMPTY_DOCUMENT, ModelDocument, extract_document
from deckly.infrastructure.card_generator.note_types import (
    NoteTypeHandler,
    OcclusionDraftHandler,
    PromptedNoteType,
)
from deckly.infrastructure.card_generator.prompt import build_prompt
from deckly.infrastructure.card_generator.untrusted import (
    JsonObject,
    UnusableOutputError,
    as_object,
    clean_text,
    read_labels,
)
from deckly.infrastructure.llm.client import LlmClient, LlmReply, LlmStop

logger = logging.getLogger(__name__)

FIRST_SOURCE_NUMBER = 1
NO_SUBJECT = ""
MAX_IMAGE_QUERY_CHARACTERS = 100
WORD_SEPARATOR = " "


def subject_of(request: GenerationRequest, material: tuple[SourceMaterial, ...]) -> str:
    if request.topic is not None:
        return request.topic
    return material[0].source.title if material else NO_SUBJECT


class DropReason(StrEnum):
    NOT_AN_OBJECT = "not_an_object"
    UNKNOWN_TYPE = "unknown_type"
    UNREQUESTED_TYPE = "unrequested_type"
    UNSUPPORTED_TYPE = "unsupported_type"
    MISMATCHED_FIELDS = "mismatched_fields"
    INVALID_CONTENT = "invalid_content"
    MISSING_SOURCE = "missing_source"
    DUPLICATE = "duplicate"
    OVER_CARD_COUNT = "over_card_count"
    OVER_OCCLUSION_CAP = "over_occlusion_cap"


class DroppedNoteError(Exception):
    def __init__(self, reason: DropReason) -> None:
        super().__init__(reason)
        self.reason = reason


@dataclass(frozen=True, slots=True)
class DraftNote:
    note: Note
    image_query: str | None


type Drafted = DraftNote | OcclusionDraft


def content_key(drafted: Drafted) -> tuple[NoteType, Hashable]:
    if isinstance(drafted, OcclusionDraft):
        return NoteType.IMAGE_OCCLUSION, drafted.duplicate_key
    return drafted.note.note_type, drafted.note.fields.duplicate_key


@dataclass(frozen=True, slots=True)
class ValidDrafts:
    notes: tuple[DraftNote, ...]
    occlusions: tuple[OcclusionDraft, ...]


def image_query_of(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    query = WORD_SEPARATOR.join(clean_text(value).split())
    if is_blank(query) or len(query) > MAX_IMAGE_QUERY_CHARACTERS:
        return None
    return query


def image_queries(drafts: tuple[DraftNote, ...]) -> tuple[ImageQuery, ...]:
    return tuple(
        ImageQuery(client_id=draft.note.client_id, text=draft.image_query)
        for draft in drafts
        if draft.image_query is not None
    )


def note_type_of(value: object) -> NoteType | None:
    if not isinstance(value, str):
        return None
    try:
        return NoteType(value)
    except ValueError:
        return None


def storable_source(source: Source) -> Source | None:
    title = strip_unstorable(source.title)
    if title == source.title:
        return source
    try:
        return replace(source, title=title)
    except InvariantViolationError:
        return None


def cited_sources(value: object, material: tuple[SourceMaterial, ...]) -> tuple[Source, ...]:
    if not isinstance(value, list):
        return ()
    numbers = [item for item in value if type(item) is int and FIRST_SOURCE_NUMBER <= item <= len(material)]
    sources = (storable_source(material[number - FIRST_SOURCE_NUMBER].source) for number in numbers)
    return tuple(dict.fromkeys(source for source in sources if source is not None))


def outcome_level(reply: LlmReply, document: ModelDocument) -> int:
    return logging.INFO if reply.stop is LlmStop.COMPLETE and document.complete else logging.WARNING


@dataclass(frozen=True, slots=True)
class NoteDrafter:
    new_id: Callable[[], UUID]
    handlers: Mapping[NoteType, NoteTypeHandler]
    occlusion: OcclusionDraftHandler | None = None

    def draft_any(
        self, raw: object, request: GenerationRequest, material: tuple[SourceMaterial, ...]
    ) -> Drafted:
        note = as_object(raw)
        if (
            note is None
            or self.occlusion is None
            or note_type_of(note.get("noteType")) is not NoteType.IMAGE_OCCLUSION
            or NoteType.IMAGE_OCCLUSION not in request.note_types
        ):
            return self.draft(raw, request.note_types, material)
        return self._occlusion_draft(note, self.occlusion, request, material)

    def _occlusion_draft(
        self,
        note: JsonObject,
        handler: OcclusionDraftHandler,
        request: GenerationRequest,
        material: tuple[SourceMaterial, ...],
    ) -> OcclusionDraft:
        fields = as_object(note.get("fields"))
        if fields is None:
            raise DroppedNoteError(DropReason.MISMATCHED_FIELDS)
        try:
            content = handler.parse_draft(fields)
            return OcclusionDraft(
                client_id=self.new_id(),
                diagram=WORD_SEPARATOR.join(content.diagram.split()),
                terms=content.terms,
                language=request.language,
                sources=cited_sources(note.get("sources"), material),
                extra=content.extra,
                tags=read_labels(note.get("tags")),
            )
        except UnusableOutputError as error:
            raise DroppedNoteError(DropReason.MISMATCHED_FIELDS) from error
        except MissingSourceError as error:
            raise DroppedNoteError(DropReason.MISSING_SOURCE) from error
        except InvariantViolationError as error:
            raise DroppedNoteError(DropReason.INVALID_CONTENT) from error

    def draft(
        self, raw: object, note_types: Collection[NoteType], material: tuple[SourceMaterial, ...]
    ) -> DraftNote:
        note = as_object(raw)
        if note is None:
            raise DroppedNoteError(DropReason.NOT_AN_OBJECT)
        fields = self._fields(note, note_types)
        try:
            built = Note(
                client_id=self.new_id(),
                fields=fields,
                sources=cited_sources(note.get("sources"), material),
                tags=read_labels(note.get("tags")),
            )
        except MissingSourceError as error:
            raise DroppedNoteError(DropReason.MISSING_SOURCE) from error
        except InvariantViolationError as error:
            raise DroppedNoteError(DropReason.INVALID_CONTENT) from error
        return DraftNote(note=built, image_query=image_query_of(note.get("image")))

    def _fields(self, note: JsonObject, note_types: Collection[NoteType]) -> NoteFields:
        handler = self._handler(note.get("noteType"), note_types)
        fields = as_object(note.get("fields"))
        if fields is None:
            raise DroppedNoteError(DropReason.MISMATCHED_FIELDS)
        try:
            return handler.parse(fields)
        except UnusableOutputError as error:
            raise DroppedNoteError(DropReason.MISMATCHED_FIELDS) from error
        except InvariantViolationError as error:
            raise DroppedNoteError(DropReason.INVALID_CONTENT) from error

    def _handler(self, value: object, note_types: Collection[NoteType]) -> NoteTypeHandler:
        note_type = note_type_of(value)
        if note_type is None:
            raise DroppedNoteError(DropReason.UNKNOWN_TYPE)
        if note_type not in note_types:
            raise DroppedNoteError(DropReason.UNREQUESTED_TYPE)
        handler = self.handlers.get(note_type)
        if handler is None:
            raise DroppedNoteError(DropReason.UNSUPPORTED_TYPE)
        return handler


@dataclass(frozen=True, slots=True)
class LlmCardGenerator:
    llm: LlmClient
    new_id: Callable[[], UUID]
    handlers: Mapping[NoteType, NoteTypeHandler]
    occlusion: OcclusionDraftHandler | None = None

    async def generate(
        self, _job_id: UUID, request: GenerationRequest, material: tuple[SourceMaterial, ...]
    ) -> GeneratedCards:
        handlers = self._prompted(request)
        if not handlers or not material:
            logger.warning(
                "card_generation_skipped",
                extra={
                    "card_count": request.card_count,
                    "generatable_types": len(handlers),
                    "material_entries": len(material),
                },
            )
            deck = repair_deck(None, subject_of(request, material))
            return GeneratedCards(result=GenerationResult(deck=deck, notes=()))
        reply = await self.llm.complete(build_prompt(request, material, handlers))
        document = EMPTY_DOCUMENT if reply.stop is LlmStop.REFUSED else extract_document(reply.text)
        drops: Counter[DropReason] = Counter()
        valid = self._valid_notes(document, request, material, drops)
        drafts = valid.notes
        queries = image_queries(drafts) if request.include_images else ()
        logger.log(
            outcome_level(reply, document),
            "card_generation_finished",
            extra={
                "reply_stop": reply.stop,
                "document_complete": document.complete,
                "returned_notes": len(document.notes),
                "kept_notes": len(drafts),
                "kept_occlusion_drafts": len(valid.occlusions),
                "dropped_notes": dict(drops),
                "image_queries": len(queries),
            },
        )
        result = GenerationResult(
            deck=repair_deck(document.deck, subject_of(request, material)),
            notes=tuple(draft.note for draft in drafts),
        )
        return GeneratedCards(result=result, image_queries=queries, occlusion_drafts=valid.occlusions)

    def _prompted(self, request: GenerationRequest) -> tuple[PromptedNoteType, ...]:
        prompted: list[PromptedNoteType] = []
        for kind in request.note_types:
            if kind is NoteType.IMAGE_OCCLUSION and self.occlusion is not None:
                prompted.append(self.occlusion)
            elif kind in self.handlers:
                prompted.append(self.handlers[kind])
        return tuple(prompted)

    def _valid_notes(
        self,
        document: ModelDocument,
        request: GenerationRequest,
        material: tuple[SourceMaterial, ...],
        drops: Counter[DropReason],
    ) -> ValidDrafts:
        drafter = NoteDrafter(new_id=self.new_id, handlers=self.handlers, occlusion=self.occlusion)
        occlusion_cap = 0 if self.occlusion is None else self.occlusion.max_drafts
        valid: list[Drafted] = []
        seen: set[tuple[NoteType, Hashable]] = set()
        occlusions = 0
        for raw in document.notes:
            try:
                drafted = drafter.draft_any(raw, request, material)
            except DroppedNoteError as error:
                drops[error.reason] += 1
                continue
            content = content_key(drafted)
            if content in seen:
                drops[DropReason.DUPLICATE] += 1
                continue
            if isinstance(drafted, OcclusionDraft):
                if occlusions == occlusion_cap:
                    drops[DropReason.OVER_OCCLUSION_CAP] += 1
                    continue
                occlusions += 1
            seen.add(content)
            valid.append(drafted)
        excess = len(valid) - request.card_count
        if excess > 0:
            drops[DropReason.OVER_CARD_COUNT] += excess
        kept = valid[: request.card_count]
        return ValidDrafts(
            notes=tuple(item for item in kept if isinstance(item, DraftNote)),
            occlusions=tuple(item for item in kept if isinstance(item, OcclusionDraft)),
        )
