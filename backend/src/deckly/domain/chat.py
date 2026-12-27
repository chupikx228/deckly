from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from enum import StrEnum
from types import MappingProxyType
from typing import Literal
from uuid import UUID

from deckly.domain.exceptions import ChatTurnTooLargeError, InvalidGenerationRequestError
from deckly.domain.notes.fields import NoteFields
from deckly.domain.notes.note_type import NoteType
from deckly.domain.text import is_blank, utf16_length

MAX_CHAT_TURNS = 20
MAX_CHAT_TURN_CHARACTERS = 1_000
MAX_CHAT_NOTES = 30
MAX_CHAT_NOTE_CHARACTERS = 2_000
MAX_CHAT_TOTAL_CHARACTERS = 24_000
MAX_CHAT_REVISED_NOTES = 10
UNREVISABLE_NOTE_TYPES = frozenset({NoteType.IMAGE_OCCLUSION})

type FieldValue = str | bool | tuple[str, ...]


class ChatRole(StrEnum):
    USER = "user"
    ASSISTANT = "assistant"


class ChatReplyKind(StrEnum):
    MESSAGE = "message"
    CLARIFY = "clarify"
    REVISE = "revise"


type TextReplyKind = Literal[ChatReplyKind.MESSAGE, ChatReplyKind.CLARIFY]


class SkipReason(StrEnum):
    INVALID_FIELDS = "invalid_fields"
    TYPE_CHANGED = "type_changed"
    HINT_CHANGED = "hint_changed"
    CLOZE_CHANGED = "cloze_changed"
    REVERSE_CHANGED = "reverse_changed"
    NEW_NUMBER = "new_number"
    TOO_LONG = "too_long"
    CONFLICTING = "conflicting"
    OVER_LIMIT = "over_limit"
    BLOCKED = "blocked"


@dataclass(frozen=True, slots=True)
class ChatMessage:
    role: ChatRole
    text: str


@dataclass(frozen=True, slots=True)
class ChatDeck:
    title: str
    language: str


@dataclass(frozen=True, slots=True)
class ChatNote:
    note_id: UUID
    note_type: NoteType
    fields: Mapping[str, FieldValue]
    hint: str | None = None

    @property
    def texts(self) -> tuple[str, ...]:
        return (*field_texts(self.fields.values()), *hint_texts(self.hint))


def field_texts(values: Iterable[object]) -> tuple[str, ...]:
    texts: list[str] = []
    for value in values:
        if isinstance(value, str):
            texts.append(value)
        elif isinstance(value, tuple | list):
            texts.extend(field_texts(value))
    return tuple(texts)


def hint_texts(hint: str | None) -> tuple[str, ...]:
    return () if hint is None else (hint,)


def total_length(texts: Iterable[str]) -> int:
    return sum(utf16_length(text) for text in texts)


@dataclass(frozen=True, slots=True)
class ChatTurnRequest:
    deck: ChatDeck
    turns: tuple[ChatMessage, ...]
    notes: tuple[ChatNote, ...]
    editable_note_ids: tuple[UUID, ...] | None = None

    def __post_init__(self) -> None:
        for broken, message in (
            (is_blank(self.deck.title), "the deck title must contain visible characters"),
            (any(is_blank(turn.text) for turn in self.turns), "every turn must contain visible characters"),
            (
                not self.turns or self.turns[-1].role is not ChatRole.USER,
                "the last turn must be from the user",
            ),
            (len(self.note_ids) != len(self.notes), "note ids must be unique"),
            (
                any(note.note_type in UNREVISABLE_NOTE_TYPES for note in self.notes),
                "an image occlusion note cannot be revised",
            ),
            (
                not self._names_editable_notes(),
                "editableNoteIds must be unique ids of sent notes, at least one",
            ),
        ):
            if broken:
                raise InvalidGenerationRequestError(message)

    @property
    def note_ids(self) -> frozenset[UUID]:
        return frozenset(note.note_id for note in self.notes)

    @property
    def editable_ids(self) -> frozenset[UUID]:
        return self.note_ids if self.editable_note_ids is None else frozenset(self.editable_note_ids)

    @property
    def user_texts(self) -> tuple[str, ...]:
        return tuple(turn.text for turn in self.turns if turn.role is ChatRole.USER)

    def _names_editable_notes(self) -> bool:
        named = self.editable_note_ids
        if named is None:
            return True
        return bool(named) and len(set(named)) == len(named) and self.note_ids.issuperset(named)


@dataclass(frozen=True, slots=True)
class ChatLimits:
    turns: int = MAX_CHAT_TURNS
    turn_characters: int = MAX_CHAT_TURN_CHARACTERS
    notes: int = MAX_CHAT_NOTES
    note_characters: int = MAX_CHAT_NOTE_CHARACTERS
    total_characters: int = MAX_CHAT_TOTAL_CHARACTERS
    revised_notes: int = MAX_CHAT_REVISED_NOTES

    def require(self, request: ChatTurnRequest) -> None:
        turn_lengths = [utf16_length(turn.text) for turn in request.turns]
        note_lengths = [total_length(note.texts) for note in request.notes]
        total = utf16_length(request.deck.title) + sum(turn_lengths) + sum(note_lengths)
        for name, size, limit in (
            ("turns", len(request.turns), self.turns),
            ("characters in one turn", max(turn_lengths, default=0), self.turn_characters),
            ("notes", len(request.notes), self.notes),
            ("characters in one note", max(note_lengths, default=0), self.note_characters),
            ("characters in total", total, self.total_characters),
        ):
            if size > limit:
                message = f"{size} {name}, the limit is {limit}"
                raise ChatTurnTooLargeError(message)


@dataclass(frozen=True, slots=True)
class RevisedNote:
    note_id: UUID
    fields: NoteFields
    hint: str | None = None


NO_SKIPS: Mapping[UUID, SkipReason] = MappingProxyType({})


@dataclass(frozen=True, slots=True)
class ChatText:
    kind: TextReplyKind
    text: str


@dataclass(frozen=True, slots=True)
class ChatRevision:
    notes: tuple[RevisedNote, ...] = ()
    skipped: Mapping[UUID, SkipReason] = NO_SKIPS

    def without_blocked(self, allowed: frozenset[UUID]) -> "ChatRevision":
        blocked = {note.note_id: SkipReason.BLOCKED for note in self.notes if note.note_id not in allowed}
        return ChatRevision(
            notes=tuple(note for note in self.notes if note.note_id in allowed),
            skipped={**self.skipped, **blocked},
        )


type ChatReply = ChatText | ChatRevision
