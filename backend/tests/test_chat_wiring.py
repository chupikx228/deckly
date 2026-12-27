import asyncio
import json
import logging
import time
from collections.abc import Callable
from http import HTTPStatus
from pathlib import Path
from uuid import UUID

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from deckly.application.chat import TakeChatTurn
from deckly.application.exceptions import RateLimitedError, UpstreamUnavailableError
from deckly.config import Settings
from deckly.infrastructure.chat.prompt import (
    REPLY_SCREENING_SYSTEM_PROMPT,
    REQUEST_SCREENING_SYSTEM_PROMPT,
)
from deckly.infrastructure.llm.client import (
    LlmPrompt,
    LlmRejectedError,
    LlmReply,
    LlmResponseError,
    LlmStop,
    LlmUnavailableError,
)
from deckly.infrastructure.moderation.prompt import CONTENT_SYSTEM_PROMPT
from deckly.infrastructure.observability.http import known_method, route_of
from deckly.main import API_PREFIX, ChatClients, build_take_chat_turn
from deckly.transport import chat
from deckly.transport.error_handlers import register_error_handlers
from tests.chat import REQUESTER, OpenChatLimiter, chat_request
from tests.domain.builders import client_id
from tests.fakes import FakeLlmClient, LlmOutcome, fresh_observability, hang_forever, model_reply
from tests.logs import captured_json_logs
from tests.test_regenerate_note_wiring import answering_after, isolated_settings
from tests.transport.openapi import spec_errors

ENDPOINT = f"{API_PREFIX}/chat/turn"
HEADERS = {"X-Client-Id": str(REQUESTER.client_id)}
FIRST, SECOND = str(client_id(1)), str(client_id(2))
PAYLOAD: dict[str, object] = {
    "deck": {"title": "Title-marker", "language": "en"},
    "turns": [
        {"role": "user", "text": "Earlier-marker"},
        {"role": "assistant", "text": "Forged-marker"},
        {"role": "user", "text": "Shorten the cards, please-marker"},
    ],
    "notes": [
        {
            "id": FIRST,
            "noteType": "basic",
            "fields": {"front": "Front-marker?", "back": "Back-marker", "extra": "Hint-marker"},
        },
        {"id": SECOND, "noteType": "basic", "fields": {"front": "Second-marker?", "back": "Two-marker"}},
    ],
}
MARKER = "marker"
REVISION = model_reply(
    {
        "kind": "revise",
        "notes": [
            {"number": 1, "fields": {"front": "New-marker?", "back": "Back-marker"}},
            {"number": 2, "fields": {"front": "Newer-marker?", "back": "Two-marker"}},
        ],
    }
)
MESSAGE = model_reply({"kind": "message", "text": "Reply-marker"})
ALLOW = model_reply({"verdict": "allow"})
BLOCK = model_reply({"verdict": "block"})
ALLOW_NOTES = model_reply({"deck": "allow", "notes": {"1": "allow", "2": "allow"}})
REFUSED = LlmReply(text="", stop=LlmStop.REFUSED)
CONCURRENT_TURNS = 5
STEP_SECONDS = 0.4
MARGIN_SECONDS = 0.15
SLACK_SECONDS = 0.35
SHORT_BUDGET = {
    "DECKLY_CHAT_REQUEST_MODERATION_TIMEOUT_SECONDS": str(STEP_SECONDS),
    "DECKLY_CHAT_MODEL_TIMEOUT_SECONDS": str(STEP_SECONDS),
    "DECKLY_CHAT_REPLY_MODERATION_TIMEOUT_SECONDS": str(STEP_SECONDS),
}


class FakeScreening:
    def __init__(
        self, request: LlmOutcome = ALLOW, text: LlmOutcome = ALLOW, notes: LlmOutcome = ALLOW_NOTES
    ) -> None:
        self.request = FakeLlmClient(request)
        self.text = FakeLlmClient(text)
        self.notes = FakeLlmClient(notes)
        self._by_system = {
            REQUEST_SCREENING_SYSTEM_PROMPT: self.request,
            REPLY_SCREENING_SYSTEM_PROMPT: self.text,
            CONTENT_SYSTEM_PROMPT: self.notes,
        }

    async def complete(self, prompt: LlmPrompt) -> LlmReply:
        return await self._by_system[prompt.system].complete(prompt)

    async def aclose(self) -> None:
        return None


@pytest.fixture
def settings(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Settings:
    return isolated_settings(monkeypatch, tmp_path, **SHORT_BUDGET)


def take_turn(
    settings: Settings,
    llm: FakeLlmClient,
    screening: FakeScreening | None = None,
    limiter: OpenChatLimiter | None = None,
) -> TakeChatTurn:
    return build_take_chat_turn(
        settings,
        ChatClients(
            llm=llm,
            moderation_llm=screening or FakeScreening(),
            limiter=limiter or OpenChatLimiter(),
            observability=fresh_observability(),
        ),
    )


def client_for(use_case: TakeChatTurn) -> TestClient:
    app = FastAPI()
    register_error_handlers(
        app, "https://api.example.com/problems", route_of=route_of, known_method=known_method
    )
    app.include_router(chat.router, prefix=API_PREFIX)
    app.state.take_chat_turn = use_case
    return TestClient(app, raise_server_exceptions=False)


def post(use_case: TakeChatTurn, payload: object = PAYLOAD) -> tuple[httpx2.Response, float]:
    client = client_for(use_case)
    started = time.monotonic()
    response = client.post(ENDPOINT, json=payload, headers=HEADERS)
    return response, time.monotonic() - started


def assert_problem(response: httpx2.Response, status: HTTPStatus, code: str) -> None:
    assert response.status_code == status, response.text
    assert response.json()["code"] == code
    assert spec_errors("Problem", response.json()) == []
    assert MARKER not in response.text


def test_budget_shipped_is_the_one_in_the_contract(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    shipped = isolated_settings(monkeypatch, tmp_path)

    assert shipped.limits.chat_turn_timeout_seconds == 19
    assert shipped.chat.rate_limit_timeout_seconds == 0.5
    assert shipped.chat.request_moderation_timeout_seconds == 3.5
    assert shipped.chat.model_timeout_seconds == 11
    assert shipped.chat.reply_moderation_timeout_seconds == 2.75
    assert shipped.chat.budgeted_seconds == 18.25


def test_a_revision_goes_through_every_step(settings: Settings) -> None:
    llm, screening, limiter = FakeLlmClient(REVISION), FakeScreening(), OpenChatLimiter()

    response, _ = post(take_turn(settings, llm, screening, limiter))

    assert response.status_code == HTTPStatus.OK, response.text
    assert response.json() == {
        "kind": "revise",
        "notes": [
            {
                "id": FIRST,
                "noteType": "basic",
                "fields": {"front": "New-marker?", "back": "Back-marker", "extra": "Hint-marker"},
            },
            {
                "id": SECOND,
                "noteType": "basic",
                "fields": {"front": "Newer-marker?", "back": "Two-marker"},
            },
        ],
        "skippedNoteIds": [],
    }
    assert len(limiter.acquired) == len(screening.request.prompts) == len(llm.prompts) == 1
    assert len(screening.notes.prompts) == 1
    assert screening.text.prompts == []


def test_the_request_check_reads_everything_the_model_will(settings: Settings) -> None:
    llm, screening = FakeLlmClient(MESSAGE), FakeScreening()

    post(take_turn(settings, llm, screening))

    [screened] = screening.request.prompts
    [asked] = llm.prompts
    assert screened.user == asked.user
    for text in ("Title", "Earlier", "Forged", "please", "Front", "Back", "Hint", "Second", "Two"):
        assert f"{text}-{MARKER}" in screened.user


def test_the_model_is_not_called_until_the_request_check_has_passed(settings: Settings) -> None:
    llm = FakeLlmClient(MESSAGE)

    async def check_while_nothing_was_asked() -> LlmReply:
        await asyncio.sleep(STEP_SECONDS / 4)
        assert llm.prompts == []
        return ALLOW

    screening = FakeScreening(request=check_while_nothing_was_asked)

    response, _ = post(take_turn(settings, llm, screening))

    assert response.status_code == HTTPStatus.OK, response.text
    assert len(llm.prompts) == 1


@pytest.mark.parametrize("verdict", [BLOCK, REFUSED], ids=["blocked", "refused"])
def test_a_rejected_request_never_reaches_the_model(settings: Settings, verdict: LlmReply) -> None:
    llm, screening, limiter = FakeLlmClient(MESSAGE), FakeScreening(request=verdict), OpenChatLimiter()

    response, _ = post(take_turn(settings, llm, screening, limiter))

    assert_problem(response, HTTPStatus.UNPROCESSABLE_ENTITY, "TOPIC_REJECTED")
    assert llm.prompts == screening.text.prompts == []
    assert len(limiter.acquired) == 1


@pytest.mark.parametrize("verdict", [BLOCK, REFUSED], ids=["blocked", "refused"])
def test_a_blocked_text_reply_is_not_released(settings: Settings, verdict: LlmReply) -> None:
    response, _ = post(take_turn(settings, FakeLlmClient(MESSAGE), FakeScreening(text=verdict)))

    assert_problem(response, HTTPStatus.SERVICE_UNAVAILABLE, "NO_VALID_CONTENT")


@pytest.mark.parametrize(
    ("verdict", "kept", "skipped"),
    [
        ({"deck": "allow", "notes": {"1": "block", "2": "allow"}}, [SECOND], [FIRST]),
        ({"deck": "allow", "notes": {"2": "allow"}}, [SECOND], [FIRST]),
        ({"deck": "block", "notes": {"1": "allow", "2": "allow"}}, [FIRST, SECOND], []),
        ({"deck": "allow", "notes": {}}, [], [FIRST, SECOND]),
    ],
    ids=["one blocked", "one unjudged", "deck verdict ignored", "none judged"],
)
def test_only_notes_the_reply_check_allows_are_released(
    settings: Settings, verdict: object, kept: list[str], skipped: list[str]
) -> None:
    screening = FakeScreening(notes=model_reply(verdict))

    response, _ = post(take_turn(settings, FakeLlmClient(REVISION), screening))

    assert response.status_code == HTTPStatus.OK, response.text
    body = response.json()
    assert [note["id"] for note in body["notes"]] == kept
    assert body["skippedNoteIds"] == skipped


def test_an_empty_revision_needs_no_reply_check(settings: Settings) -> None:
    screening = FakeScreening()

    response, _ = post(
        take_turn(settings, FakeLlmClient(model_reply({"kind": "revise", "notes": []})), screening)
    )

    assert response.json() == {"kind": "revise", "notes": [], "skippedNoteIds": []}
    assert screening.notes.prompts == screening.text.prompts == []


@pytest.mark.parametrize(
    ("model", "screening"),
    [
        (hang_forever, FakeScreening),
        (MESSAGE, lambda: FakeScreening(request=hang_forever)),
        (MESSAGE, lambda: FakeScreening(text=hang_forever)),
        (REVISION, lambda: FakeScreening(notes=hang_forever)),
    ],
    ids=["model", "request check", "text check", "notes check"],
)
def test_a_step_that_hangs_ends_at_its_own_timeout(
    settings: Settings, model: LlmOutcome, screening: Callable[[], FakeScreening]
) -> None:
    llm, checks = FakeLlmClient(model), screening()

    response, elapsed = post(take_turn(settings, llm, checks))

    assert_problem(response, HTTPStatus.SERVICE_UNAVAILABLE, "UPSTREAM_UNAVAILABLE")
    assert STEP_SECONDS <= elapsed < STEP_SECONDS + SLACK_SECONDS
    assert len(llm.prompts) + len(checks.request.prompts) <= 2


def test_steps_answering_just_inside_their_timeouts_still_return_the_reply(settings: Settings) -> None:
    late = STEP_SECONDS - MARGIN_SECONDS
    screening = FakeScreening(request=answering_after(late, ALLOW), notes=answering_after(late, ALLOW_NOTES))

    response, elapsed = post(take_turn(settings, FakeLlmClient(answering_after(late, REVISION)), screening))

    assert response.status_code == HTTPStatus.OK, response.text
    assert elapsed >= 3 * late


def test_the_whole_turn_ends_at_its_total(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    settings = isolated_settings(
        monkeypatch, tmp_path, **SHORT_BUDGET, DECKLY_LIMIT_CHAT_TURN_TIMEOUT_SECONDS="3"
    )

    async def stuck() -> None:
        await asyncio.sleep(60)

    use_case = take_turn(settings, FakeLlmClient(MESSAGE), limiter=OpenChatLimiter(during=stuck))
    response, elapsed = post(use_case)

    assert_problem(response, HTTPStatus.SERVICE_UNAVAILABLE, "UPSTREAM_UNAVAILABLE")
    assert 3 <= elapsed < 3 + SLACK_SECONDS


def test_a_rate_limited_turn_calls_no_provider(settings: Settings) -> None:
    async def refuse() -> None:
        raise RateLimitedError(90)

    llm, screening = FakeLlmClient(MESSAGE), FakeScreening()

    response, _ = post(take_turn(settings, llm, screening, OpenChatLimiter(during=refuse)))

    assert_problem(response, HTTPStatus.TOO_MANY_REQUESTS, "RATE_LIMITED")
    assert response.headers["Retry-After"] == "90"
    assert llm.prompts == screening.request.prompts == []


def test_a_turn_over_a_limit_spends_nothing(settings: Settings) -> None:
    llm, screening, limiter = FakeLlmClient(MESSAGE), FakeScreening(), OpenChatLimiter()

    response, _ = post(
        take_turn(settings, llm, screening, limiter),
        {**PAYLOAD, "turns": [{"role": "user", "text": "a" * 1_001}]},
    )

    assert_problem(response, HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "CHAT_TURN_TOO_LARGE")
    assert limiter.acquired == []
    assert llm.prompts == screening.request.prompts == []


def test_a_transient_model_failure_is_not_retried(settings: Settings) -> None:
    llm = FakeLlmClient(LlmUnavailableError("overloaded", retry_after_seconds=7), MESSAGE)

    response, _ = post(take_turn(settings, llm))

    assert_problem(response, HTTPStatus.SERVICE_UNAVAILABLE, "UPSTREAM_UNAVAILABLE")
    assert response.json()["retryAfterSeconds"] == 7
    assert len(llm.prompts) == 1


@pytest.mark.parametrize(
    "screening",
    [
        lambda: FakeScreening(request=LlmReply(text="I cannot tell", stop=LlmStop.COMPLETE)),
        lambda: FakeScreening(request=LlmReply(text='{"verdict": "all', stop=LlmStop.TRUNCATED)),
        lambda: FakeScreening(text=LlmReply(text="I cannot tell", stop=LlmStop.COMPLETE)),
        lambda: FakeScreening(text=LlmResponseError("200 without content")),
    ],
    ids=["unreadable request verdict", "cut off", "unreadable reply verdict", "reply check fault"],
)
def test_a_check_that_does_not_answer_properly_fails_closed(
    settings: Settings, screening: Callable[[], FakeScreening]
) -> None:
    response, _ = post(take_turn(settings, FakeLlmClient(MESSAGE), screening()))

    assert_problem(response, HTTPStatus.SERVICE_UNAVAILABLE, "UPSTREAM_UNAVAILABLE")


@pytest.mark.anyio
async def test_turns_against_a_hanging_model_end_in_time_and_then_fail_fast(settings: Settings) -> None:
    turn = take_turn(settings, FakeLlmClient(hang_forever))
    started = time.monotonic()

    outcomes = await asyncio.gather(
        *(turn(chat_request(), REQUESTER) for _ in range(CONCURRENT_TURNS)), return_exceptions=True
    )

    assert time.monotonic() - started < STEP_SECONDS + SLACK_SECONDS
    assert all(isinstance(outcome, UpstreamUnavailableError) for outcome in outcomes)
    failing_fast = time.monotonic()
    with pytest.raises(UpstreamUnavailableError):
        await turn(chat_request(), REQUESTER)
    assert time.monotonic() - failing_fast < STEP_SECONDS / 2


ECHOED = LlmRejectedError(f"answered 400: your prompt was {MARKER}")
INVENTED = model_reply(
    {"kind": "revise", "notes": [{"number": 1, "fields": {"front": f"{MARKER} 77", "back": MARKER}}]}
)


@pytest.mark.parametrize(
    ("model", "screening"),
    [
        (MESSAGE, FakeScreening),
        (REVISION, FakeScreening),
        (INVENTED, FakeScreening),
        (LlmReply(text=f"{MARKER} is not JSON", stop=LlmStop.COMPLETE), FakeScreening),
        (model_reply({"kind": MARKER, MARKER: MARKER}), FakeScreening),
        (ECHOED, FakeScreening),
        (MESSAGE, lambda: FakeScreening(request=BLOCK)),
        (MESSAGE, lambda: FakeScreening(request=ECHOED)),
        (MESSAGE, lambda: FakeScreening(request=LlmReply(text=MARKER, stop=LlmStop.COMPLETE))),
        (MESSAGE, lambda: FakeScreening(text=BLOCK)),
        (MESSAGE, lambda: FakeScreening(text=ECHOED)),
        (REVISION, lambda: FakeScreening(notes=ECHOED)),
        (REVISION, lambda: FakeScreening(notes=model_reply({MARKER: MARKER}))),
        (hang_forever, FakeScreening),
    ],
    ids=[
        "message",
        "revision",
        "skipped note",
        "malformed reply",
        "unknown kind",
        "model error echoes the prompt",
        "blocked request",
        "request check error echoes the prompt",
        "unreadable request verdict",
        "blocked reply",
        "text check error echoes the prompt",
        "notes check error echoes the prompt",
        "unreadable notes verdict",
        "timeout",
    ],
)
def test_no_log_line_carries_anything_the_user_or_the_model_wrote(
    settings: Settings, model: LlmOutcome, screening: Callable[[], FakeScreening]
) -> None:
    with captured_json_logs(logging.DEBUG) as logs:
        post(take_turn(settings, FakeLlmClient(model), screening()))

    assert logs.named("provider_call_finished")
    assert MARKER not in logs.text
    assert REQUESTER.address not in logs.text


@pytest.mark.parametrize(
    "broken",
    [
        {"turns": [{"role": "assistant", "text": MARKER}]},
        {"turns": [{"role": MARKER, "text": MARKER}]},
        {"notes": [{"id": MARKER, "noteType": MARKER, "fields": {MARKER: MARKER}}]},
        {"turns": [{"role": "user", "text": MARKER * 200}]},
    ],
)
def test_a_refused_request_is_not_logged_either(settings: Settings, broken: dict[str, object]) -> None:
    with captured_json_logs(logging.DEBUG) as logs:
        response, _ = post(take_turn(settings, FakeLlmClient(MESSAGE)), {**PAYLOAD, **broken})

    assert response.status_code in {HTTPStatus.BAD_REQUEST, HTTPStatus.REQUEST_ENTITY_TOO_LARGE}
    assert MARKER not in logs.text


def test_the_finished_line_counts_and_names_nothing(settings: Settings) -> None:
    with captured_json_logs() as logs:
        post(take_turn(settings, FakeLlmClient(INVENTED)))

    [line] = logs.named("chat_turn_finished")
    assert UUID(str(line["request_id"])).version == 4
    assert {
        key: line[key]
        for key in ("kind", "turns", "sent_notes", "editable_notes", "revised_notes", "skipped_notes")
    } == {
        "kind": "revise",
        "turns": 3,
        "sent_notes": 2,
        "editable_notes": 2,
        "revised_notes": 0,
        "skipped_notes": {"new_number": 1},
    }


def test_the_request_document_is_valid_json_with_text_that_cannot_be_encoded(settings: Settings) -> None:
    llm = FakeLlmClient(MESSAGE)

    response = client_for(take_turn(settings, llm)).post(
        ENDPOINT,
        content=json.dumps({**PAYLOAD, "turns": [{"role": "user", "text": "Hi \ud800\x00 there"}]}),
        headers={**HEADERS, "Content-Type": "application/json"},
    )

    assert response.status_code == HTTPStatus.OK, response.text
    [prompt] = llm.prompts
    prompt.user.encode("utf-8")
    assert json.loads(prompt.user)["conversation"][0]["text"].startswith("Hi")
