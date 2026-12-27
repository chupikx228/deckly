from collections.abc import Callable
from dataclasses import replace
from uuid import UUID

import pytest

from deckly.domain.chat import (
    MAX_CHAT_NOTE_CHARACTERS,
    MAX_CHAT_NOTES,
    MAX_CHAT_TOTAL_CHARACTERS,
    MAX_CHAT_TURN_CHARACTERS,
    MAX_CHAT_TURNS,
    ChatDeck,
    ChatLimits,
    ChatNote,
    ChatRevision,
    ChatTurnRequest,
    FieldValue,
    RevisedNote,
    SkipReason,
)
from deckly.domain.exceptions import ChatTurnTooLargeError, InvalidGenerationRequestError
from deckly.domain.notes.basic import BasicFields
from deckly.domain.notes.note_type import NoteType
from tests.chat import assistant, chat_note, chat_request, user
from tests.domain.builders import client_id

LIMITS = ChatLimits()
EMOJI = "\N{GRINNING FACE}"


def test_the_shipped_limits_are_the_ones_in_the_contract() -> None:
    assert (
        ChatLimits(
            turns=20,
            turn_characters=1_000,
            notes=30,
            note_characters=2_000,
            total_characters=24_000,
            revised_notes=10,
        )
        == LIMITS
    )


def with_turns(count: int) -> ChatTurnRequest:
    return replace(chat_request(), turns=(user("hi"),) * count)


def with_turn_of(length: int) -> ChatTurnRequest:
    return chat_request(text="a" * length)


def with_notes(count: int) -> ChatTurnRequest:
    return chat_request(*(chat_note(number) for number in range(1, count + 1)))


def with_note_of(length: int) -> ChatTurnRequest:
    fields: dict[str, FieldValue] = {
        "question": "q",
        "answer": "a",
        "distractors": ("b", "c" * (length - 3)),
    }
    return chat_request(chat_note(1, NoteType.MULTIPLE_CHOICE, fields))


def with_hint_filling_a_note_of(length: int) -> ChatTurnRequest:
    return chat_request(chat_note(1, fields={"front": "f", "back": "b"}, hint="h" * (length - 2)))


def with_total_of(length: int) -> ChatTurnRequest:
    return ChatTurnRequest(
        deck=ChatDeck(title="t" * (length - 2), language="en"), turns=(user("hi"),), notes=()
    )


@pytest.mark.parametrize(
    ("build", "limit"),
    [
        (with_turns, MAX_CHAT_TURNS),
        (with_turn_of, MAX_CHAT_TURN_CHARACTERS),
        (with_notes, MAX_CHAT_NOTES),
        (with_note_of, MAX_CHAT_NOTE_CHARACTERS),
        (with_hint_filling_a_note_of, MAX_CHAT_NOTE_CHARACTERS),
        (with_total_of, MAX_CHAT_TOTAL_CHARACTERS),
    ],
    ids=["turns", "turn characters", "notes", "note characters", "hint characters", "total characters"],
)
def test_every_cap_holds_at_the_limit_and_refuses_one_more(
    build: Callable[[int], ChatTurnRequest], limit: int
) -> None:
    LIMITS.require(build(limit))

    with pytest.raises(ChatTurnTooLargeError):
        LIMITS.require(build(limit + 1))


def test_an_assistant_turn_is_held_to_the_same_length() -> None:
    long = replace(chat_request(), turns=(assistant("a" * 1_001), user("hi")))

    with pytest.raises(ChatTurnTooLargeError):
        LIMITS.require(long)


def test_lengths_are_utf16_units_like_the_client_counts() -> None:
    LIMITS.require(chat_request(text=EMOJI * 500))

    with pytest.raises(ChatTurnTooLargeError):
        LIMITS.require(chat_request(text=EMOJI * 501))


def test_title_turns_notes_and_hints_all_count_towards_the_total() -> None:
    limits = ChatLimits(total_characters=8)
    request = ChatTurnRequest(
        deck=ChatDeck(title="tt", language="en"),
        turns=(user("uu"),),
        notes=(chat_note(1, fields={"front": "f", "back": "b"}, hint="hh"),),
    )

    limits.require(request)
    with pytest.raises(ChatTurnTooLargeError):
        limits.require(replace(request, deck=ChatDeck(title="ttt", language="en")))


@pytest.mark.parametrize(
    "broken",
    [
        lambda valid: replace(valid, turns=()),
        lambda valid: replace(valid, turns=(assistant("Hi"),)),
        lambda valid: replace(valid, turns=(user(" \N{ZERO WIDTH SPACE}"),)),
        lambda valid: replace(valid, turns=(assistant(""), user("hi"))),
        lambda valid: replace(valid, deck=ChatDeck(title=" ", language="en")),
        lambda valid: replace(valid, notes=(chat_note(1), chat_note(1))),
        lambda valid: replace(valid, notes=(ChatNote(client_id(1), NoteType.IMAGE_OCCLUSION, {}),)),
        lambda valid: replace(valid, editable_note_ids=()),
        lambda valid: replace(valid, editable_note_ids=(client_id(9),)),
        lambda valid: replace(valid, editable_note_ids=(client_id(1), client_id(1))),
    ],
    ids=[
        "no turns",
        "last turn from the assistant",
        "blank turn",
        "blank earlier turn",
        "blank title",
        "repeated note id",
        "image occlusion",
        "nothing editable",
        "editable note not sent",
        "repeated editable id",
    ],
)
def test_a_turn_that_makes_no_sense_is_refused(
    broken: Callable[[ChatTurnRequest], ChatTurnRequest],
) -> None:
    valid = chat_request()

    with pytest.raises(InvalidGenerationRequestError):
        broken(valid)


def test_every_sent_note_is_editable_unless_the_client_narrows_it() -> None:
    assert chat_request().editable_ids == {client_id(1), client_id(2)}
    assert chat_request(editable=(client_id(2),)).editable_ids == {client_id(2)}


def test_a_blocked_note_moves_from_the_revision_to_the_skipped_ones() -> None:
    def revised(note_id: UUID) -> RevisedNote:
        return RevisedNote(note_id=note_id, fields=BasicFields(front="f", back="b"))

    revision = ChatRevision(
        notes=(revised(client_id(1)), revised(client_id(2))),
        skipped={client_id(3): SkipReason.NEW_NUMBER},
    )

    screened = revision.without_blocked(frozenset({client_id(2)}))

    assert [note.note_id for note in screened.notes] == [client_id(2)]
    assert screened.skipped == {client_id(3): SkipReason.NEW_NUMBER, client_id(1): SkipReason.BLOCKED}
