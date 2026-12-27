from collections.abc import Mapping
from http import HTTPStatus
from uuid import UUID

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from deckly.application.chat import TakeChatTurn
from deckly.application.exceptions import NoValidContentError, RateLimitedError, UpstreamUnavailableError
from deckly.domain.chat import (
    ChatLimits,
    ChatReply,
    ChatReplyKind,
    ChatRevision,
    ChatText,
    ChatTurnRequest,
    RevisedNote,
    SkipReason,
    TextReplyKind,
)
from deckly.domain.exceptions import TopicRejectedError
from deckly.domain.notes.note_type import NoteType
from deckly.infrastructure.observability.http import known_method, route_of
from deckly.main import API_PREFIX
from deckly.transport import chat
from deckly.transport.error_handlers import RETRY_AFTER_HEADER, register_error_handlers
from deckly.transport.problem import PROBLEM_JSON_MEDIA_TYPE
from tests.chat import OpenChatLimiter
from tests.domain.builders import FIELDS_BY_TYPE, T0, client_id
from tests.transport.openapi import declared_responses, spec_errors

ENDPOINT = f"{API_PREFIX}/chat/turn"
CLIENT_ID = "0b6f7c1e-4a3d-4f2e-9c8b-7a6d5e4f3a21"
FIRST, SECOND, UNSENT = (str(client_id(number)) for number in (1, 2, 3))
BASIC = {"front": "Capital of France?", "back": "Paris"}
FIELDS: dict[str, dict[str, object]] = {
    "basic": {**BASIC},
    "basic_reversed": {**BASIC},
    "basic_type_in": {**BASIC},
    "basic_optional_reversed": {**BASIC, "addReverse": False},
    "cloze": {"text": "{{c1::Paris}}", "extra": "France"},
    "multiple_choice": {"question": "Capital?", "answer": "Paris", "distractors": ["Rome", "Bonn"]},
}
HINTED_TYPES = ["basic", "basic_reversed", "basic_type_in", "basic_optional_reversed"]


def note(note_type: str = "basic", note_id: str = FIRST, **fields: object) -> dict[str, object]:
    return {"id": note_id, "noteType": note_type, "fields": {**FIELDS[note_type], **fields}}


MINIMAL: dict[str, object] = {
    "deck": {"title": "Capitals", "language": "en"},
    "turns": [{"role": "user", "text": "Shorter, please"}],
    "notes": [note(), note(note_id=SECOND)],
}


def with_(**overrides: object) -> dict[str, object]:
    return {**MINIMAL, **overrides}


def without(field: str) -> dict[str, object]:
    return {key: value for key, value in MINIMAL.items() if key != field}


class ScriptedChat:
    def __init__(self, reply: ChatReply | Exception | None = None) -> None:
        self.outcome = reply or ChatText(kind=ChatReplyKind.MESSAGE, text="Done")
        self.requests: list[ChatTurnRequest] = []
        self.limiter = OpenChatLimiter()

    async def reply(self, request: ChatTurnRequest) -> ChatReply:
        self.requests.append(request)
        if isinstance(self.outcome, Exception):
            raise self.outcome
        return self.outcome

    async def allows_request(self, request: ChatTurnRequest) -> bool:
        return bool(request.turns)

    async def allows_text(self, text: str) -> bool:
        return bool(text)

    async def allowed_notes(self, _deck: object, notes: tuple[RevisedNote, ...]) -> frozenset[UUID]:
        return frozenset(revised.note_id for revised in notes)

    def post(self, payload: object, headers: Mapping[str, str] | None = None) -> httpx2.Response:
        app = FastAPI()
        register_error_handlers(
            app, "https://api.example.com/problems", route_of=route_of, known_method=known_method
        )
        app.include_router(chat.router, prefix=API_PREFIX)
        app.state.take_chat_turn = TakeChatTurn(
            limits=ChatLimits(),
            limiter=self.limiter,
            moderator=self,
            reviser=self,
            clock=lambda: T0,
            new_request_id=lambda: client_id(9),
            timeout_seconds=5,
        )
        client = TestClient(app, raise_server_exceptions=False)
        return client.post(ENDPOINT, json=payload, headers=headers or {"X-Client-Id": CLIENT_ID})


def assert_declared(response: httpx2.Response) -> None:
    assert str(response.status_code) in declared_responses("/chat/turn", "post"), response.text


def assert_reply(response: httpx2.Response) -> dict[str, object]:
    assert response.status_code == HTTPStatus.OK, response.text
    assert_declared(response)
    body: dict[str, object] = response.json()
    assert spec_errors("ChatTurnReply", body) == []
    return body


def assert_problem(response: httpx2.Response, status: HTTPStatus, code: str) -> dict[str, object]:
    assert response.status_code == status, response.text
    assert response.headers["content-type"] == PROBLEM_JSON_MEDIA_TYPE
    assert_declared(response)
    body: dict[str, object] = response.json()
    assert spec_errors("Problem", body) == []
    assert body["code"] == code
    return body


@pytest.mark.parametrize("kind", [ChatReplyKind.MESSAGE, ChatReplyKind.CLARIFY])
def test_a_text_reply_matches_the_spec(kind: TextReplyKind) -> None:
    body = assert_reply(ScriptedChat(ChatText(kind=kind, text="Which card?")).post(MINIMAL))

    assert body == {"kind": kind, "text": "Which card?"}


@pytest.mark.parametrize("note_type", list(FIELDS))
def test_a_revised_note_of_every_type_matches_the_spec(note_type: str) -> None:
    revised = RevisedNote(note_id=client_id(1), fields=FIELDS_BY_TYPE[NoteType(note_type)])
    scripted = ScriptedChat(ChatRevision(notes=(revised,), skipped={client_id(2): SkipReason.TOO_LONG}))
    payload = with_(notes=[note(note_type), note(note_id=SECOND)])
    assert spec_errors("ChatTurnRequest", payload) == []

    body = assert_reply(scripted.post(payload))

    [returned] = body["notes"] if isinstance(body["notes"], list) else []
    assert (returned["id"], returned["noteType"]) == (FIRST, note_type)
    assert set(returned["fields"]) == set(FIELDS[note_type])
    assert body["skippedNoteIds"] == [SECOND]


@pytest.mark.parametrize("note_type", HINTED_TYPES)
@pytest.mark.parametrize("hint", ["Think of a river", "", "  spaced  "])
def test_a_hint_is_accepted_and_returned_as_it_was_sent(note_type: str, hint: str) -> None:
    payload = with_(notes=[note(note_type, extra=hint)])
    assert spec_errors("ChatTurnRequest", payload) == []
    revised = RevisedNote(note_id=client_id(1), fields=FIELDS_BY_TYPE[NoteType(note_type)], hint=hint)
    scripted = ScriptedChat(ChatRevision(notes=(revised,)))

    body = assert_reply(scripted.post(payload))

    [request] = scripted.requests
    assert request.notes[0].hint == hint
    assert "extra" not in request.notes[0].fields
    [returned] = body["notes"] if isinstance(body["notes"], list) else []
    assert returned["fields"]["extra"] == hint


ACCEPTED: dict[str, dict[str, object]] = {
    "minimal": MINIMAL,
    "no notes": with_(notes=[]),
    "one editable": with_(editableNoteIds=[SECOND]),
    "every type": with_(notes=[note(kind, str(client_id(n))) for n, kind in enumerate(FIELDS, start=1)]),
    "language with region": with_(deck={"title": "x", "language": "en-GB"}),
    "cloze without extra": with_(notes=[{"id": FIRST, "noteType": "cloze", "fields": {"text": "{{c1::a}}"}}]),
    "fields the server would not write itself": with_(notes=[note("cloze", text="{{c1::a}} {{c3::b}}")]),
    "two user turns in a row": with_(turns=[{"role": "user", "text": "a"}, {"role": "user", "text": "b"}]),
}

SPEC_AND_SERVER_REJECT: dict[str, object] = {
    "deck missing": without("deck"),
    "turns missing": without("turns"),
    "notes missing": without("notes"),
    "notes null": with_(notes=None),
    "no turns": with_(turns=[]),
    "unknown role": with_(turns=[{"role": "system", "text": "x"}]),
    "empty turn": with_(turns=[{"role": "user", "text": ""}]),
    "turn text a number": with_(turns=[{"role": "user", "text": 1}]),
    "turn with an unknown field": with_(turns=[{"role": "user", "text": "x", "id": 1}]),
    "empty title": with_(deck={"title": "", "language": "en"}),
    "language missing": with_(deck={"title": "x"}),
    "unknown field": with_(stream=True),
    "unknown field on a note": with_(notes=[{**note(), "tags": []}]),
    "unknown note type": with_(notes=[{**note(), "noteType": "flashcard"}]),
    "note id not a uuid": with_(notes=[note(note_id="1")]),
    "nothing editable": with_(editableNoteIds=[]),
    "editable null": with_(editableNoteIds=None),
    "editable repeated": with_(editableNoteIds=[FIRST, FIRST]),
    "not an object": [MINIMAL],
}

SERVER_REJECTS: dict[str, object] = {
    "last turn from the assistant": with_(turns=[{"role": "assistant", "text": "x"}]),
    "blank turn": with_(turns=[{"role": "user", "text": " \u200b"}]),
    "blank title": with_(deck={"title": "  ", "language": "en"}),
    "bad language": with_(deck={"title": "x", "language": "english please"}),
    "repeated note id": with_(notes=[note(), note()]),
    "note id in capitals": with_(notes=[note(note_id=FIRST.upper().replace("0", "A", 1))]),
    "editable id not sent": with_(editableNoteIds=[UNSENT]),
    "image occlusion": with_(notes=[{"id": FIRST, "noteType": "image_occlusion", "fields": {}}]),
    "fields of another type": with_(notes=[{**note(), "fields": FIELDS["cloze"]}]),
    "field missing": with_(notes=[{**note(), "fields": {"front": "x"}}]),
    "field of a wrong type": with_(notes=[note(back=1)]),
    "unknown note field": with_(notes=[note(tags=[])]),
    "null hint": with_(notes=[note(extra=None)]),
    "hint of a wrong type": with_(notes=[note(extra=["a"])]),
    "hint on multiple choice": with_(notes=[note("multiple_choice", extra="a")]),
    "addReverse as text": with_(notes=[note("basic_optional_reversed", addReverse="true")]),
    "addReverse as a number": with_(notes=[note("basic_optional_reversed", addReverse=1)]),
}


@pytest.mark.parametrize("payload", ACCEPTED.values(), ids=ACCEPTED)
def test_what_the_spec_allows_is_served(payload: dict[str, object]) -> None:
    assert spec_errors("ChatTurnRequest", payload) == []

    assert_reply(ScriptedChat().post(payload))


@pytest.mark.parametrize("payload", SPEC_AND_SERVER_REJECT.values(), ids=SPEC_AND_SERVER_REJECT)
def test_what_the_spec_forbids_is_a_400(payload: object) -> None:
    assert spec_errors("ChatTurnRequest", payload) != []

    assert_refused_before_anything_ran(payload)


@pytest.mark.parametrize("payload", SERVER_REJECTS.values(), ids=SERVER_REJECTS)
def test_what_only_the_server_can_tell_is_a_400(payload: object) -> None:
    assert_refused_before_anything_ran(payload)


def assert_refused_before_anything_ran(payload: object) -> None:
    scripted = ScriptedChat()

    assert_problem(scripted.post(payload), HTTPStatus.BAD_REQUEST, "VALIDATION_FAILED")

    assert scripted.requests == []
    assert scripted.limiter.acquired == []


@pytest.mark.parametrize("header", [None, "not-a-uuid", CLIENT_ID.upper()])
def test_the_client_id_is_required_and_canonical(header: str | None) -> None:
    headers = {"X-Other": "1"} if header is None else {"X-Client-Id": header}

    assert_problem(ScriptedChat().post(MINIMAL, headers), HTTPStatus.BAD_REQUEST, "VALIDATION_FAILED")


@pytest.mark.parametrize(
    "payload",
    [
        with_(turns=[{"role": "user", "text": "x"}] * 21),
        with_(turns=[{"role": "user", "text": "x" * 1_001}]),
        with_(notes=[note(note_id=str(client_id(number))) for number in range(1, 32)]),
        with_(notes=[note(extra="x" * 2_000)]),
        with_(deck={"title": "x" * 24_000, "language": "en"}),
    ],
    ids=["turns", "turn", "notes", "note with its hint", "total"],
)
def test_over_a_limit_is_a_413_that_costs_nothing(payload: dict[str, object]) -> None:
    assert spec_errors("ChatTurnRequest", payload) == []
    scripted = ScriptedChat()

    assert_problem(scripted.post(payload), HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "CHAT_TURN_TOO_LARGE")

    assert scripted.requests == []
    assert scripted.limiter.acquired == []


@pytest.mark.parametrize(
    ("error", "status", "code", "retry_after"),
    [
        (TopicRejectedError("no"), HTTPStatus.UNPROCESSABLE_ENTITY, "TOPIC_REJECTED", None),
        (RateLimitedError(120), HTTPStatus.TOO_MANY_REQUESTS, "RATE_LIMITED", "120"),
        (UpstreamUnavailableError(5), HTTPStatus.SERVICE_UNAVAILABLE, "UPSTREAM_UNAVAILABLE", "5"),
        (NoValidContentError("no"), HTTPStatus.SERVICE_UNAVAILABLE, "NO_VALID_CONTENT", None),
    ],
)
def test_every_failure_is_a_declared_problem(
    error: Exception, status: HTTPStatus, code: str, retry_after: str | None
) -> None:
    response = ScriptedChat(error).post(MINIMAL)

    assert_problem(response, status, code)
    assert response.headers.get(RETRY_AFTER_HEADER) == retry_after


def test_the_requester_is_the_client_and_its_address() -> None:
    scripted = ScriptedChat()

    assert_reply(scripted.post(MINIMAL))

    [requester] = scripted.limiter.acquired
    assert str(requester.client_id) == CLIENT_ID
    assert requester.address
