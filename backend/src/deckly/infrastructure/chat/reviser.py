import logging
from collections.abc import Mapping
from dataclasses import dataclass, field

from deckly.application.exceptions import NoValidContentError
from deckly.domain.chat import (
    ChatLimits,
    ChatNote,
    ChatReply,
    ChatRevision,
    ChatText,
    ChatTurnRequest,
    RevisedNote,
    SkipReason,
    field_texts,
    hint_texts,
    total_length,
)
from deckly.domain.exceptions import InvariantViolationError
from deckly.domain.notes.basic import BasicOptionalReversedFields
from deckly.domain.notes.cloze import CLOZE_CLOSING, ClozeFields, cloze_numbers
from deckly.domain.notes.fields import NoteFields
from deckly.domain.notes.note_type import NoteType
from deckly.domain.numbers import adds_number, numbers_in
from deckly.infrastructure.card_generator.note_types import (
    LENIENT_CLOZE_OPENING,
    NoteTypeHandler,
    cloze_rank,
)
from deckly.infrastructure.card_generator.untrusted import JsonObject, UnusableOutputError, clean_text
from deckly.infrastructure.chat.faults import chat_faults_as_upstream
from deckly.infrastructure.chat.parser import DraftCard, DraftRevision, UnusableReplyError, parse_reply
from deckly.infrastructure.chat.prompt import build_chat_prompt
from deckly.infrastructure.llm.client import LlmClient
from deckly.infrastructure.moderation.prompt import FIRST_NOTE_NUMBER
from deckly.infrastructure.resilience import ProviderOperation

HINT_FIELD = "extra"
PROMPTED_HINT_KEY = "hint"

logger = logging.getLogger(__name__)


def comparable(fields: Mapping[str, object]) -> dict[str, object]:
    cleaned = {key: comparable_value(value) for key, value in fields.items()}
    return {key: value for key, value in cleaned.items() if key != HINT_FIELD or value != ""}


def comparable_value(value: object) -> object:
    if isinstance(value, str):
        return clean_text(value)
    if isinstance(value, tuple | list):
        return [comparable_value(item) for item in value]
    return value


def cloze_ranks(text: object) -> set[tuple[int, str]]:
    return {cloze_rank(digits) for digits in LENIENT_CLOZE_OPENING.findall(str(text))}


def keeps_cloze_numbers(note: ChatNote, draft: JsonObject, revised: ClozeFields) -> bool:
    sent = cloze_ranks(note.fields.get("text"))
    returned = cloze_ranks(draft.get("text"))
    stored = {cloze_rank(str(number)) for number in cloze_numbers(revised.text)}
    return sent == returned == stored


def without_cloze_markers(text: str, replacement: str) -> str:
    return LENIENT_CLOZE_OPENING.sub(replacement, text).replace(CLOZE_CLOSING, replacement)


def known_numbers(request: ChatTurnRequest) -> frozenset[str]:
    shown = [text for note in request.notes for text in note.texts]
    written = [without_cloze_markers(text, joined) for text in shown for joined in ("", " ")]
    return frozenset().union(*(numbers_in(text) for text in (*written, *request.user_texts)))


@dataclass(frozen=True, slots=True)
class CardReview:
    limits: ChatLimits
    handlers: Mapping[NoteType, NoteTypeHandler]
    known: frozenset[str]

    def judge(self, note: ChatNote, card: DraftCard) -> RevisedNote | SkipReason | None:
        if card.changes.get("noteType", note.note_type) != note.note_type:
            return SkipReason.TYPE_CHANGED
        fields = dict(card.fields)
        if changes_hint(note, proposed_hints(note, card, fields)):
            return SkipReason.HINT_CHANGED
        restore_omitted_context(note, fields)
        if comparable(fields) == comparable(note.fields):
            return None
        try:
            revised = self.handlers[note.note_type].parse(fields)
        except (UnusableOutputError, InvariantViolationError):
            return SkipReason.INVALID_FIELDS
        return self._guarded(note, fields, revised)

    def _guarded(self, note: ChatNote, fields: JsonObject, revised: NoteFields) -> RevisedNote | SkipReason:
        if isinstance(revised, ClozeFields) and not keeps_cloze_numbers(note, fields, revised):
            return SkipReason.CLOZE_CHANGED
        if (
            isinstance(revised, BasicOptionalReversedFields)
            and revised.add_reverse is not note.fields["addReverse"]
        ):
            return SkipReason.REVERSE_CHANGED
        texts = tuple(clean_text(text) for text in field_texts(fields.values()))
        if any(adds_number(without_cloze_markers(text, ""), self.known) for text in texts):
            return SkipReason.NEW_NUMBER
        if total_length((*texts, *hint_texts(note.hint))) > self.limits.note_characters:
            return SkipReason.TOO_LONG
        return RevisedNote(note_id=note.note_id, fields=revised, hint=note.hint)


def restore_omitted_context(note: ChatNote, fields: dict[str, object]) -> None:
    if note.note_type is NoteType.CLOZE and fields.get(HINT_FIELD) is None:
        fields[HINT_FIELD] = note.fields[HINT_FIELD]


def proposed_hints(note: ChatNote, card: DraftCard, fields: dict[str, object]) -> list[object]:
    proposed = [card.changes[PROMPTED_HINT_KEY]] if PROMPTED_HINT_KEY in card.changes else []
    if note.note_type is not NoteType.CLOZE and HINT_FIELD in fields:
        proposed.append(fields.pop(HINT_FIELD))
    return proposed


def changes_hint(note: ChatNote, proposed: list[object]) -> bool:
    return any(comparable_value(hint) != clean_text(note.hint or "") for hint in proposed)


@dataclass(slots=True)
class Outcome:
    revised: list[RevisedNote] = field(default_factory=list)
    reasons: dict[int, SkipReason] = field(default_factory=dict)
    discarded: int = 0


@dataclass(frozen=True, slots=True)
class LlmChatReviser:
    llm: LlmClient
    handlers: Mapping[NoteType, NoteTypeHandler]
    limits: ChatLimits

    async def reply(self, request: ChatTurnRequest) -> ChatReply:
        with chat_faults_as_upstream(ProviderOperation.CHAT_TURN):
            answer = await self.llm.complete(build_chat_prompt(request, self.limits.revised_notes))
        try:
            parsed = parse_reply(answer, self.limits.turn_characters)
        except UnusableReplyError as error:
            logger.warning("chat_reply_unusable", extra={"defect": error.defect, "reply_stop": answer.stop})
            message = "the model's reply is not usable"
            raise NoValidContentError(message) from None
        return parsed if isinstance(parsed, ChatText) else self._revision(request, parsed)

    def _revision(self, request: ChatTurnRequest, draft: DraftRevision) -> ChatRevision:
        editable = {
            number: note
            for number, note in enumerate(request.notes, start=FIRST_NOTE_NUMBER)
            if note.note_id in request.editable_ids
        }
        review = CardReview(limits=self.limits, handlers=self.handlers, known=known_numbers(request))
        outcome = Outcome()
        for number, cards in cards_by_number(draft).items():
            note = editable.get(number)
            if note is None:
                outcome.discarded += 1
                continue
            self._settle(outcome, number, judged(review, note, cards))
        for number in draft.remaining:
            if number in editable and number not in cards_by_number(draft):
                outcome.reasons[number] = SkipReason.OVER_LIMIT
        if outcome.discarded:
            logger.warning("chat_cards_discarded", extra={"discarded_cards": outcome.discarded})
        return ChatRevision(
            notes=tuple(outcome.revised),
            skipped={editable[number].note_id: outcome.reasons[number] for number in sorted(outcome.reasons)},
        )

    def _settle(self, outcome: Outcome, number: int, result: RevisedNote | SkipReason | None) -> None:
        if isinstance(result, SkipReason):
            outcome.reasons[number] = result
        elif result is not None and len(outcome.revised) >= self.limits.revised_notes:
            outcome.reasons[number] = SkipReason.OVER_LIMIT
        elif result is not None:
            outcome.revised.append(result)


def cards_by_number(draft: DraftRevision) -> dict[int, list[DraftCard]]:
    cards: dict[int, list[DraftCard]] = {}
    for card in draft.cards:
        cards.setdefault(card.number, []).append(card)
    return cards


def judged(review: CardReview, note: ChatNote, cards: list[DraftCard]) -> RevisedNote | SkipReason | None:
    first = cards[0]
    if any(card != first for card in cards[1:]):
        return SkipReason.CONFLICTING
    return review.judge(note, first)
