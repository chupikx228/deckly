import json
from collections.abc import Set as AbstractSet
from dataclasses import dataclass
from enum import StrEnum
from typing import NoReturn

from deckly.domain.chat import ChatReplyKind, ChatText, TextReplyKind
from deckly.domain.text import is_blank, utf16_length
from deckly.infrastructure.card_generator.untrusted import JsonObject, as_object, clean_text
from deckly.infrastructure.llm.client import LlmReply, LlmStop

TEXT_KEYS = frozenset({"kind", "text"})
REVISION_KEYS = frozenset({"kind", "notes"})
REVISION_OPTIONAL_KEYS = frozenset({"remaining"})
CARD_KEYS = frozenset({"number", "fields"})
CARD_OPTIONAL_KEYS = frozenset({"noteType", "hint"})
NO_KEYS: frozenset[str] = frozenset()


class ReplyDefect(StrEnum):
    REFUSED = "refused"
    TRUNCATED = "truncated"
    EMPTY = "empty"
    NOT_JSON = "not_json"
    NOT_AN_OBJECT = "not_an_object"
    UNKNOWN_KIND = "unknown_kind"
    WRONG_KEYS = "wrong_keys"
    BAD_TEXT = "bad_text"
    BAD_CARD = "bad_card"


class UnusableReplyError(Exception):
    def __init__(self, defect: ReplyDefect) -> None:
        super().__init__(defect)
        self.defect = defect


@dataclass(frozen=True, slots=True)
class DraftCard:
    number: int
    fields: JsonObject
    changes: JsonObject


@dataclass(frozen=True, slots=True)
class DraftRevision:
    cards: tuple[DraftCard, ...]
    remaining: tuple[int, ...]


def reject_constant(_name: str) -> NoReturn:
    raise UnusableReplyError(ReplyDefect.NOT_JSON)


def without_repeated_keys(pairs: list[tuple[str, object]]) -> dict[str, object]:
    document = dict(pairs)
    if len(document) != len(pairs):
        raise UnusableReplyError(ReplyDefect.WRONG_KEYS)
    return document


REPLY_DECODER = json.JSONDecoder(
    object_pairs_hook=without_repeated_keys, parse_constant=reject_constant, strict=False
)


def decoded(text: str) -> object:
    if not text.strip():
        raise UnusableReplyError(ReplyDefect.EMPTY)
    try:
        value: object = REPLY_DECODER.decode(text)
    except (ValueError, RecursionError):
        raise UnusableReplyError(ReplyDefect.NOT_JSON) from None
    return value


def require_only(
    document: JsonObject, required: AbstractSet[str], optional: AbstractSet[str] = NO_KEYS
) -> None:
    if not required <= set(document) <= required | optional:
        raise UnusableReplyError(ReplyDefect.WRONG_KEYS)


def kind_of(document: JsonObject) -> ChatReplyKind:
    kind = document.get("kind")
    if not isinstance(kind, str) or kind not in ChatReplyKind:
        raise UnusableReplyError(ReplyDefect.UNKNOWN_KIND)
    return ChatReplyKind(kind)


def card_number(value: object) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        raise UnusableReplyError(ReplyDefect.BAD_CARD)
    return value


def parse_card(value: object) -> DraftCard:
    card = as_object(value)
    if card is None:
        raise UnusableReplyError(ReplyDefect.BAD_CARD)
    require_only(card, CARD_KEYS, CARD_OPTIONAL_KEYS)
    fields = as_object(card["fields"])
    if fields is None:
        raise UnusableReplyError(ReplyDefect.BAD_CARD)
    changes = {key: card[key] for key in CARD_OPTIONAL_KEYS if key in card}
    return DraftCard(number=card_number(card["number"]), fields=fields, changes=changes)


def as_list(value: object) -> list[object]:
    if not isinstance(value, list):
        raise UnusableReplyError(ReplyDefect.BAD_CARD)
    return value


def parse_text(kind: TextReplyKind, document: JsonObject, max_characters: int) -> ChatText:
    require_only(document, TEXT_KEYS)
    text = document["text"]
    if not isinstance(text, str):
        raise UnusableReplyError(ReplyDefect.BAD_TEXT)
    cleaned = clean_text(text)
    if is_blank(cleaned) or utf16_length(cleaned) > max_characters:
        raise UnusableReplyError(ReplyDefect.BAD_TEXT)
    return ChatText(kind=kind, text=cleaned)


def parse_revision(document: JsonObject) -> DraftRevision:
    require_only(document, REVISION_KEYS, REVISION_OPTIONAL_KEYS)
    return DraftRevision(
        cards=tuple(parse_card(card) for card in as_list(document["notes"])),
        remaining=tuple(card_number(number) for number in as_list(document.get("remaining", []))),
    )


def parse_reply(reply: LlmReply, max_text_characters: int) -> ChatText | DraftRevision:
    if reply.stop is LlmStop.REFUSED:
        raise UnusableReplyError(ReplyDefect.REFUSED)
    if reply.stop is LlmStop.TRUNCATED:
        raise UnusableReplyError(ReplyDefect.TRUNCATED)
    document = as_object(decoded(reply.text))
    if document is None:
        raise UnusableReplyError(ReplyDefect.NOT_AN_OBJECT)
    kind = kind_of(document)
    if kind is ChatReplyKind.REVISE:
        return parse_revision(document)
    return parse_text(kind, document, max_text_characters)
