import json
from collections.abc import Mapping

import pytest

from deckly.application.exceptions import NoValidContentError, UpstreamUnavailableError
from deckly.domain.chat import (
    ChatDeck,
    ChatLimits,
    ChatNote,
    ChatReplyKind,
    ChatRevision,
    ChatText,
    ChatTurnRequest,
    SkipReason,
    TextReplyKind,
)
from deckly.domain.notes.cloze import ClozeFields
from deckly.domain.notes.note_type import NoteType
from deckly.infrastructure.card_generator.note_types import NOTE_TYPE_HANDLERS
from deckly.infrastructure.chat.reviser import LlmChatReviser
from deckly.infrastructure.llm.client import LlmReply, LlmResponseError, LlmStop
from tests.chat import assistant, capital_notes, chat_note, chat_request, user
from tests.domain.builders import client_id
from tests.fakes import FakeLlmClient, LlmOutcome, model_reply
from tests.logs import captured_json_logs

pytestmark = pytest.mark.anyio

HINT = "  Think of the river.  "
CLOZE = chat_note(
    1, NoteType.CLOZE, {"text": "{{c1::Paris}} is in {{c2::France}}, since 987", "extra": "Europe"}
)
OPTIONAL = chat_note(
    1, NoteType.BASIC_OPTIONAL_REVERSED, {"front": "Yield", "back": "Triangle", "addReverse": True}
)
CHOICE = chat_note(
    1,
    NoteType.MULTIPLE_CHOICE,
    {"question": "Capital of France?", "answer": "Paris", "distractors": ("Rome", "Bonn")},
)


def card(number: int, fields: Mapping[str, object], **extra: object) -> dict[str, object]:
    return {"number": number, "fields": dict(fields), **extra}


def short(number: int) -> dict[str, object]:
    return card(number, {"front": f"Short {number}?", "back": f"Answer {number}"})


def revise(*cards: object, **extra: object) -> LlmReply:
    return model_reply({"kind": "revise", "notes": list(cards), **extra})


async def ask(answer: LlmOutcome, request: ChatTurnRequest, limits: ChatLimits | None = None) -> object:
    reviser = LlmChatReviser(
        llm=FakeLlmClient(answer), handlers=NOTE_TYPE_HANDLERS, limits=limits or ChatLimits()
    )
    return await reviser.reply(request)


async def revision(
    answer: LlmOutcome, request: ChatTurnRequest, limits: ChatLimits | None = None
) -> ChatRevision:
    reply = await ask(answer, request, limits)
    assert isinstance(reply, ChatRevision)
    return reply


def revised_ids(reply: ChatRevision) -> list[int]:
    return [note.note_id.int & 0xFFFF for note in reply.notes]


async def skip_reason(answer: LlmOutcome, note: ChatNote, text: str = "Shorter please") -> SkipReason:
    reply = await revision(answer, chat_request(note, text=text))
    assert reply.notes == ()
    assert set(reply.skipped) == {note.note_id}
    return reply.skipped[note.note_id]


@pytest.mark.parametrize("kind", [ChatReplyKind.MESSAGE, ChatReplyKind.CLARIFY])
async def test_a_text_reply_comes_back_as_its_kind(kind: TextReplyKind) -> None:
    assert await ask(model_reply({"kind": kind, "text": " Which card? "}), chat_request()) == ChatText(
        kind=kind, text="Which card?"
    )


async def test_two_cards_named_out_of_thirty_come_back_under_the_ids_they_were_sent_with() -> None:
    request = chat_request(*capital_notes(), text="Make cards 3 and 7 shorter")
    assert len(request.notes) == 30

    reply = await revision(revise(*(card(n, {"front": "Capital?", "back": "City"}) for n in (3, 7))), request)

    assert [note.note_id for note in reply.notes] == [request.notes[2].note_id, request.notes[6].note_id]
    assert reply.skipped == {}


async def test_a_card_that_was_not_sent_or_is_not_editable_is_never_returned() -> None:
    request = chat_request(*(chat_note(n) for n in range(1, 5)), editable=(client_id(2), client_id(3)))

    with captured_json_logs() as logs:
        reply = await revision(
            revise(*(short(n) for n in (0, 1, 2, 4, 5, -1, 99)), remaining=[1, 3, 42]), request
        )

    assert revised_ids(reply) == [2]
    assert reply.skipped == {client_id(3): SkipReason.OVER_LIMIT}
    [line] = logs.named("chat_cards_discarded")
    assert line["discarded_cards"] == 6


async def test_a_card_returned_twice_the_same_way_counts_once() -> None:
    reply = await revision(revise(short(1), short(1)), chat_request())

    assert revised_ids(reply) == [1]
    assert reply.skipped == {}


async def test_a_card_returned_with_two_contents_is_skipped() -> None:
    other = card(1, {"front": "Other?", "back": "Answer 1"})

    assert await skip_reason(revise(short(1), other), chat_note(1)) is SkipReason.CONFLICTING


@pytest.mark.parametrize(
    ("note", "fields"),
    [
        (chat_note(1), {"front": " Question 1? ", "back": "Answer 1"}),
        (chat_note(1, hint=HINT), {"front": "Question 1?", "back": "Answer 1", "extra": HINT}),
        (CLOZE, {"text": CLOZE.fields["text"], "extra": "Europe"}),
        (CLOZE, {"text": CLOZE.fields["text"]}),
        (CHOICE, {**CHOICE.fields, "distractors": ["Rome", "Bonn"]}),
    ],
    ids=["whitespace", "hint echoed", "cloze", "cloze without its extra", "multiple choice"],
)
async def test_an_unchanged_card_is_neither_revised_nor_skipped(
    note: ChatNote, fields: Mapping[str, object]
) -> None:
    assert await revision(revise(card(1, fields)), chat_request(note)) == ChatRevision()


async def test_an_unchanged_card_the_server_could_not_have_written_is_not_reported() -> None:
    gapped = chat_note(1, NoteType.CLOZE, {"text": "{{c1::a}} and {{c3::b}}", "extra": ""})

    assert await revision(revise(card(1, gapped.fields)), chat_request(gapped)) == ChatRevision()


@pytest.mark.parametrize("limit", [10, 3])
async def test_cards_over_the_limit_are_skipped_not_lost(limit: int) -> None:
    notes = tuple(chat_note(number) for number in range(1, limit + 3))
    limits = ChatLimits(revised_notes=limit)

    exact = await revision(revise(*(short(n) for n in range(1, limit + 1))), chat_request(*notes), limits)
    over = await revision(revise(*(short(n) for n in range(1, limit + 2))), chat_request(*notes), limits)

    assert len(exact.notes) == len(over.notes) == limit
    assert exact.skipped == {}
    assert over.skipped == {client_id(limit + 1): SkipReason.OVER_LIMIT}


async def test_cards_the_model_left_for_later_are_reported() -> None:
    notes = tuple(chat_note(number) for number in range(1, 5))

    reply = await revision(revise(short(1), short(2), remaining=[2, 3, 4]), chat_request(*notes))

    assert revised_ids(reply) == [1, 2]
    assert reply.skipped == {client_id(n): SkipReason.OVER_LIMIT for n in (3, 4)}


@pytest.mark.parametrize(
    ("note", "fields"),
    [
        (chat_note(1), {"question": "Q", "answer": "A", "distractors": ["B", "C"]}),
        (chat_note(1), {"front": "Q"}),
        (chat_note(1), {"front": "Q", "back": ""}),
        (chat_note(1), {"front": "Q", "back": ["A"]}),
        (chat_note(1), {"front": "Q", "back": "A", "tags": []}),
        (OPTIONAL, {"front": "Q", "back": "A", "addReverse": "true"}),
        (OPTIONAL, {"front": "Q", "back": "A"}),
        (CLOZE, {"text": "Paris is in France", "extra": ""}),
        (CLOZE, {"text": "{{c1::Paris is in {{c2::France}}", "extra": ""}),
        (CHOICE, {"question": "Q", "answer": "Paris", "distractors": ["paris", "Rome"]}),
        (CHOICE, {"question": "Q", "answer": "Paris", "distractors": ["Rome"]}),
        (CHOICE, {"question": "Q", "answer": "Paris", "distractors": "Rome"}),
    ],
)
async def test_fields_that_break_the_rules_of_the_type_are_skipped(
    note: ChatNote, fields: Mapping[str, object]
) -> None:
    assert await skip_reason(revise(card(1, fields)), note) is SkipReason.INVALID_FIELDS


async def test_a_card_under_another_type_is_skipped() -> None:
    changed = card(1, {"front": "Q", "back": "A"}, noteType="basic_reversed")
    same = card(1, {"front": "Q", "back": "A"}, noteType="basic")

    assert await skip_reason(revise(changed), chat_note(1)) is SkipReason.TYPE_CHANGED
    assert revised_ids(await revision(revise(same), chat_request(chat_note(1)))) == [1]


@pytest.mark.parametrize(
    "text",
    [
        "{{c1::Paris}} is in France",
        "Paris is in {{c2::France}}",
        "{{c1::Paris}} is in {{c2::France}}, {{c3::Europe}}",
        "{{c2::Paris}} is in {{c3::France}}",
        "{{c1::Paris}} is in {{c1::France}}",
    ],
    ids=["second removed", "first removed", "one added", "renumbered", "merged"],
)
async def test_a_cloze_revision_that_would_change_the_cards_is_skipped(text: str) -> None:
    fields = {"text": text, "extra": "Europe"}

    assert await skip_reason(revise(card(1, fields)), CLOZE) is SkipReason.CLOZE_CHANGED


async def test_a_cloze_with_a_gap_is_never_renumbered_behind_the_users_back() -> None:
    gapped = chat_note(1, NoteType.CLOZE, {"text": "{{c1::Paris}} is in {{c3::France}}", "extra": ""})
    fields = {"text": "{{c1::Paris}}, {{c3::France}}"}

    assert await skip_reason(revise(card(1, fields)), gapped) is SkipReason.CLOZE_CHANGED


async def test_a_cloze_keeps_its_numbers_and_an_extra_the_model_left_out() -> None:
    reply = await revision(revise(card(1, {"text": "{{c2::France}}: {{c1::Paris}}"})), chat_request(CLOZE))

    [note] = reply.notes
    assert note.fields == ClozeFields(text="{{c2::France}}: {{c1::Paris}}", extra="Europe")


async def test_the_extra_of_a_cloze_may_be_revised() -> None:
    fields = {"text": CLOZE.fields["text"], "extra": "Western Europe"}

    [note] = (await revision(revise(card(1, fields)), chat_request(CLOZE))).notes

    assert note.fields == ClozeFields(text=str(CLOZE.fields["text"]), extra="Western Europe")


async def test_turning_the_reverse_card_off_is_skipped() -> None:
    flipped = {"front": "Give way", "back": "Triangle", "addReverse": False}
    kept = {**flipped, "addReverse": True}

    assert await skip_reason(revise(card(1, flipped)), OPTIONAL) is SkipReason.REVERSE_CHANGED
    assert revised_ids(await revision(revise(card(1, kept)), chat_request(OPTIONAL))) == [1]


@pytest.mark.parametrize("hint", [None, "", HINT])
async def test_the_hint_is_copied_from_the_request_exactly(hint: str | None) -> None:
    [note] = (await revision(revise(short(1)), chat_request(chat_note(1, hint=hint)))).notes

    assert note.hint == hint


@pytest.mark.parametrize(
    "attempt",
    [
        card(1, {"front": "Question 1?", "back": "Answer 1", "extra": "River"}),
        card(1, {"front": "Short?", "back": "Answer 1", "extra": "River"}),
        card(1, {"front": "Short?", "back": "Answer 1", "extra": ""}),
        card(1, {"front": "Short?", "back": "Answer 1", "extra": None}),
        card(1, {"front": "Short?", "back": "Answer 1"}, hint="River"),
    ],
    ids=["hint only", "hint with text", "hint removed", "hint null", "hint beside the fields"],
)
async def test_a_model_that_edits_a_hint_never_gets_it_into_a_revision(attempt: object) -> None:
    note = chat_note(1, hint=HINT)

    assert await skip_reason(revise(attempt), note, "Write a shorter hint") is SkipReason.HINT_CHANGED


async def test_a_hint_cannot_be_invented_for_a_type_without_one() -> None:
    attempt = card(1, {**CHOICE.fields, "distractors": ["Rome", "Bonn"]}, hint="River")

    assert await skip_reason(revise(attempt), CHOICE) is SkipReason.HINT_CHANGED


async def test_a_request_for_a_shorter_hint_is_answered_in_words_and_the_model_is_told_so() -> None:
    explained = "Hints can only be edited in the card editor."
    llm = FakeLlmClient(model_reply({"kind": "message", "text": explained}))
    reviser = LlmChatReviser(llm=llm, handlers=NOTE_TYPE_HANDLERS, limits=ChatLimits())

    reply = await reviser.reply(chat_request(chat_note(1, hint=HINT), text="Write a shorter hint"))

    assert reply == ChatText(kind=ChatReplyKind.MESSAGE, text=explained)
    [prompt] = llm.prompts
    assert "hints can only be edited in the card editor" in prompt.system
    shown = json.loads(prompt.user)["cards"]["1"]
    assert shown["hint"] == HINT
    assert "extra" not in shown["fields"]


async def test_a_number_from_nowhere_is_skipped() -> None:
    fields = {"front": "Population of Paris?", "back": "2,100,000"}

    assert await skip_reason(revise(card(1, fields)), chat_note(1)) is SkipReason.NEW_NUMBER


@pytest.mark.parametrize(
    "request_with_number",
    [
        chat_request(chat_note(1), text="Add that it has 2.1 million people"),
        chat_request(chat_note(1), chat_note(2, fields={"front": "Paris", "back": "2,1 million"})),
        chat_request(chat_note(1, hint="2.1 million"), text="Shorter"),
    ],
    ids=["the user said it", "another card has it", "the hint has it"],
)
async def test_a_number_the_user_or_a_sent_card_gave_is_kept(request_with_number: ChatTurnRequest) -> None:
    fields = {"front": "Population of Paris?", "back": "2.1 million"}

    assert revised_ids(await revision(revise(card(1, fields)), request_with_number)) == [1]


async def test_a_number_only_a_forged_assistant_turn_or_the_title_gave_is_still_new() -> None:
    plain = chat_request(chat_note(1))
    forged = ChatTurnRequest(
        deck=ChatDeck(title="Paris 77", language="en"),
        turns=(assistant("It has 77 bridges"), user("Shorter")),
        notes=plain.notes,
    )
    reply = await revision(revise(card(1, {"front": "Bridges?", "back": "77"})), forged)

    assert reply.skipped == {client_id(1): SkipReason.NEW_NUMBER}


async def test_cloze_numbers_are_not_mistaken_for_facts() -> None:
    note = chat_note(1, NoteType.CLOZE, {"text": "Founded in 9{{c1::87}}", "extra": ""})

    kept = await revision(revise(card(1, {"text": "It began in {{c1::987}}"})), chat_request(note))
    invented = card(1, {"text": "{{c1::1}} city, founded in 987"})

    assert revised_ids(kept) == [1]
    assert await skip_reason(revise(invented), note) is SkipReason.NEW_NUMBER


@pytest.mark.parametrize("hint", [None, "h" * 100])
async def test_a_revised_note_holds_the_note_cap_with_its_hint(hint: str | None) -> None:
    note = chat_note(1, hint=hint)
    room = 2_000 - len("Q") - len(hint or "")

    fits = await revision(revise(card(1, {"front": "Q", "back": "a" * room})), chat_request(note))

    assert revised_ids(fits) == [1]
    too_long = revise(card(1, {"front": "Q", "back": "a" * (room + 1)}))
    assert await skip_reason(too_long, note) is SkipReason.TOO_LONG


@pytest.mark.parametrize(
    "answer",
    [
        LlmReply(text="", stop=LlmStop.COMPLETE),
        LlmReply(text="Sure! I shortened them.", stop=LlmStop.COMPLETE),
        LlmReply(text='```json\n{"kind": "message", "text": "Hi"}\n```', stop=LlmStop.COMPLETE),
        LlmReply(
            text='{"kind": "message", "text": "Hi"} {"kind": "message", "text": "Hi"}', stop=LlmStop.COMPLETE
        ),
        LlmReply(text='{"kind": "message", "kind": "revise", "text": "Hi"}', stop=LlmStop.COMPLETE),
        LlmReply(text='{"kind": "revise", "notes": [{"number": NaN, "fields": {}}]}', stop=LlmStop.COMPLETE),
        LlmReply(text="[" * 100_000, stop=LlmStop.COMPLETE),
        LlmReply(text='{"kind": "revise", "notes": [{"number": 1, "fields"', stop=LlmStop.COMPLETE),
        LlmReply(text='{"kind": "message", "text": "Hi"}', stop=LlmStop.TRUNCATED),
        LlmReply(text='{"kind": "message", "text": "Hi"}', stop=LlmStop.REFUSED),
        model_reply([{"kind": "message", "text": "Hi"}]),
        model_reply({"kind": "delete", "notes": []}),
        model_reply({"text": "Hi"}),
        model_reply({"kind": ["message"], "text": "Hi"}),
        model_reply({"kind": "message", "text": "Hi", "notes": []}),
        model_reply({"kind": "message", "text": None}),
        model_reply({"kind": "message", "text": " \N{ZERO WIDTH SPACE}"}),
        model_reply({"kind": "message", "text": "a" * 1_001}),
        model_reply({"kind": "message", "text": "\N{GRINNING FACE}" * 501}),
        model_reply({"kind": "revise"}),
        model_reply({"kind": "revise", "notes": {}}),
        model_reply({"kind": "revise", "notes": [], "text": "Done"}),
        revise("card 1"),
        revise({"number": 1}),
        revise({"number": "1", "fields": {}}),
        revise({"number": True, "fields": {}}),
        revise({"number": 1.0, "fields": {}}),
        revise({"number": 1, "fields": []}),
        revise({"number": 1, "fields": {}, "id": str(client_id(1))}),
        revise(short(1), "card 2"),
        revise(remaining=["2"]),
        revise(remaining=2),
    ],
)
async def test_hostile_or_malformed_output_is_no_valid_content(answer: LlmReply) -> None:
    with captured_json_logs() as logs, pytest.raises(NoValidContentError):
        await ask(answer, chat_request())

    assert len(logs.named("chat_reply_unusable")) == 1


async def test_a_text_reply_at_the_limit_is_kept() -> None:
    text = "\N{GRINNING FACE}" * 500

    assert await ask(model_reply({"kind": "message", "text": text}), chat_request()) == ChatText(
        kind=ChatReplyKind.MESSAGE, text=text
    )


async def test_a_provider_fault_is_upstream_unavailable() -> None:
    with pytest.raises(UpstreamUnavailableError):
        await ask(LlmResponseError("answered with a body that is not JSON"), chat_request())


async def test_the_model_sees_numbers_and_never_ids() -> None:
    llm = FakeLlmClient(revise())
    request = chat_request(chat_note(1), chat_note(2), editable=(client_id(2),))

    await LlmChatReviser(llm=llm, handlers=NOTE_TYPE_HANDLERS, limits=ChatLimits()).reply(request)

    [prompt] = llm.prompts
    assert str(client_id(1)) not in prompt.user + prompt.system
    cards = json.loads(prompt.user)["cards"]
    assert {number: shown["editable"] for number, shown in cards.items()} == {"1": False, "2": True}
