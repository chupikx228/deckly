from collections.abc import Callable
from dataclasses import replace
from http import HTTPStatus
from uuid import UUID

import httpx2
import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from pydantic import ValidationError

from deckly.application.exceptions import UpstreamUnavailableError
from deckly.domain.notes.note_type import NoteType
from deckly.domain.notes.registry import NOTE_FIELDS_BY_TYPE
from deckly.infrastructure.observability.http import known_method, route_of
from deckly.main import API_PREFIX
from deckly.transport import generations
from deckly.transport.error_handlers import RETRY_AFTER_HEADER, register_error_handlers
from deckly.transport.generations import CLIENT_ID_HEADER, IDEMPOTENCY_KEY_HEADER, UNKNOWN_ADDRESS, address_of
from deckly.transport.problem import PROBLEM_JSON_MEDIA_TYPE
from tests.domain.builders import unregister
from tests.fakes import DOCUMENT_ID, QUOTA_LIMIT, QUOTA_RETRY_AFTER_SECONDS, UPLOADED_DOCUMENT, Harness
from tests.timing import LINEAR_COST_SCALE, MAX_LINEAR_COST_GROWTH, cpu_costs
from tests.transport.openapi import declared_responses, spec_errors

ENDPOINT = f"{API_PREFIX}/generations"
CLIENT_ID = "0b6f7c1e-4a3d-4f2e-9c8b-7a6d5e4f3a21"
OTHER_CLIENT_ID = "8d1c2b3a-4f5e-4d6c-8b7a-9e0f1a2b3c4d"
IDEMPOTENCY_KEY = "2c9e8f7a-6b5d-4c3e-8f1a-0b9c8d7e6f5a"
VALID_HEADERS = {"Idempotency-Key": IDEMPOTENCY_KEY, "X-Client-Id": CLIENT_ID}
MINIMAL = {"topic": "Road signs", "language": "ru", "cardCount": 40}
TEST_CLIENT_ADDRESS = "testclient"
REGISTERED_NOTE_TYPES = [str(note_type) for note_type in NOTE_FIELDS_BY_TYPE]
NEEDS_A_VISION_PROVIDER = frozenset({NoteType.IMAGE_OCCLUSION})
GENERATABLE_NOTE_TYPES = [
    str(note_type) for note_type in NOTE_FIELDS_BY_TYPE if note_type not in NEEDS_A_VISION_PROVIDER
]


def build_client(harness: Harness) -> TestClient:
    app = FastAPI()
    register_error_handlers(
        app, "https://api.example.com/problems", route_of=route_of, known_method=known_method
    )
    app.include_router(generations.router, prefix=API_PREFIX)
    app.state.create_generation = harness.create
    return TestClient(app, raise_server_exceptions=False)


def post(client: TestClient, payload: object, headers: dict[str, str] | None = None) -> httpx2.Response:
    return client.post(ENDPOINT, json=payload, headers=VALID_HEADERS if headers is None else headers)


def with_(**overrides: object) -> dict[str, object]:
    return {**MINIMAL, **overrides}


def without(field: str) -> dict[str, object]:
    return {key: value for key, value in MINIMAL.items() if key != field}


def assert_created(response: httpx2.Response) -> None:
    assert response.status_code == HTTPStatus.ACCEPTED, response.text
    assert response.headers["content-type"] == "application/json"
    assert spec_errors("GenerationJobCreated", response.json()) == []


def assert_problem(response: httpx2.Response, status: HTTPStatus, code: str) -> None:
    assert response.status_code == status, response.text
    assert response.headers["content-type"] == PROBLEM_JSON_MEDIA_TYPE
    body = response.json()
    assert spec_errors("Problem", body) == []
    assert body["code"] == code
    assert body["status"] == status


def assert_validation_failed(response: httpx2.Response) -> None:
    assert_problem(response, HTTPStatus.BAD_REQUEST, "VALIDATION_FAILED")


ACCEPTED_PAYLOADS: dict[str, dict[str, object]] = {
    "minimal": MINIMAL,
    "topic at 3": with_(topic="abc"),
    "topic at 200": with_(topic="x" * 200),
    "topic at 200 astral code points": with_(topic="\N{GRINNING FACE}" * 200),
    "topic at 3 after trimming": with_(topic="  abc  "),
    "topic at 3 visible characters around invisibles": with_(topic="a\N{ZERO WIDTH SPACE}bc"),
    "topic with a zero-width joiner emoji": with_(
        topic="\N{WOMAN}\N{ZERO WIDTH JOINER}\N{PERSONAL COMPUTER} basics"
    ),
    "topic with combining marks on letters": with_(topic="Cafe\N{COMBINING ACUTE ACCENT} culture"),
    "topic in Devanagari with spacing marks": with_(topic="\u0939\u093f\u0928\u094d\u0926\u0940"),
    "cardCount at 5": with_(cardCount=5),
    "cardCount at 200": with_(cardCount=200),
    "every field": {
        "topic": "Road signs of the Russian traffic code",
        "language": "ru",
        "cardCount": 40,
        "difficulty": "advanced",
        "noteTypes": ["basic", "cloze", "multiple_choice"],
        "includeImages": True,
        "instructions": "Focus on warning and prohibitory signs",
    },
    "difficulty beginner": with_(difficulty="beginner"),
    "difficulty intermediate": with_(difficulty="intermediate"),
    "every generatable note type with images": with_(noteTypes=GENERATABLE_NOTE_TYPES, includeImages=True),
    "every generatable note type without images": with_(
        noteTypes=GENERATABLE_NOTE_TYPES, includeImages=False
    ),
    "includeImages false": with_(includeImages=False),
    "instructions empty": with_(instructions=""),
    "instructions at 500": with_(instructions="x" * 500),
    "language with region": with_(language="en-US"),
    "language with script and region": with_(language="zh-Hant-TW"),
    "language with numeric region": with_(language="es-419"),
    "language with variant": with_(language="de-CH-1996"),
    "language with extension and private use": with_(language="en-a-bbb-x-a-ccc"),
    "language private use only": with_(language="x-klingon"),
    "language grandfathered irregular": with_(language="i-klingon"),
    "language in any case": with_(language="EN-us"),
    "language with extlang": with_(language="zh-yue-HK"),
}

SPEC_AND_SERVER_REJECT: dict[str, object] = {
    "topic at 2": with_(topic="ab"),
    "topic at 201": with_(topic="x" * 201),
    "topic at 201 astral code points": with_(topic="\N{GRINNING FACE}" * 201),
    "topic missing": without("topic"),
    "topic not a string": with_(topic=12345),
    "topic null": with_(topic=None),
    "language missing": without("language"),
    "language not a string": with_(language=7),
    "cardCount at 4": with_(cardCount=4),
    "cardCount at 201": with_(cardCount=201),
    "cardCount zero": with_(cardCount=0),
    "cardCount negative": with_(cardCount=-5),
    "cardCount as string": with_(cardCount="40"),
    "cardCount fractional": with_(cardCount=40.5),
    "cardCount boolean": with_(cardCount=True),
    "cardCount missing": without("cardCount"),
    "cardCount null": with_(cardCount=None),
    "difficulty unknown": with_(difficulty="expert"),
    "difficulty wrong case": with_(difficulty="Advanced"),
    "difficulty null": with_(difficulty=None),
    "noteTypes empty": with_(noteTypes=[]),
    "noteTypes unknown": with_(noteTypes=["flashcard"]),
    "noteTypes duplicated": with_(noteTypes=["basic", "cloze", "basic"]),
    "noteTypes as string": with_(noteTypes="basic"),
    "noteTypes null": with_(noteTypes=None),
    "image_occlusion with includeImages omitted": with_(noteTypes=["image_occlusion"]),
    "image_occlusion with includeImages false": with_(
        noteTypes=["basic", "image_occlusion"], includeImages=False
    ),
    "includeImages as string": with_(includeImages="true"),
    "includeImages as number": with_(includeImages=1),
    "includeImages null": with_(includeImages=None),
    "instructions at 501": with_(instructions="x" * 501),
    "instructions null": with_(instructions=None),
    "instructions not a string": with_(instructions=["focus"]),
    "unknown field": with_(model="gpt"),
    "snake_case field": {**without("cardCount"), "card_count": 40},
    "body is an array": [MINIMAL],
    "body is null": None,
    "body is a string": "Road signs",
}

SERVER_ONLY_REJECT: dict[str, dict[str, object]] = {
    "language empty": with_(language=""),
    "language with underscore": with_(language="en_US"),
    "language single letter": with_(language="e"),
    "language too long a subtag": with_(language="abcdefghi"),
    "language trailing hyphen": with_(language="en-"),
    "language leading hyphen": with_(language="-en"),
    "language empty subtag": with_(language="en--US"),
    "language with space": with_(language="en US"),
    "language with trailing newline": with_(language="en\n"),
    "language digits": with_(language="123"),
    "language non-ascii letter folding to ascii": with_(language="en-u\N{LATIN SMALL LETTER LONG S}"),
    "language kelvin sign": with_(language="en-\N{KELVIN SIGN}R"),
    "language cyrillic": with_(language="\N{CYRILLIC SMALL LETTER ER}\N{CYRILLIC SMALL LETTER U}"),
    "language natural name": with_(language="Russian language"),
    "language irregular tag with kelvin sign": with_(language="i-\N{KELVIN SIGN}lingon"),
    "topic whitespace only": with_(topic="   "),
    "topic of mixed whitespace": with_(topic=" \t\n\r\u3000\u00a0 "),
    "topic at 2 after trimming": with_(topic="  ab  "),
    "topic of zero-width spaces only": with_(topic="\N{ZERO WIDTH SPACE}" * 5),
    "topic of byte order marks only": with_(topic="\N{ZERO WIDTH NO-BREAK SPACE}" * 5),
    "topic of invisible format characters": with_(
        topic="\N{ZERO WIDTH JOINER}\N{ZERO WIDTH NON-JOINER}\N{LEFT-TO-RIGHT MARK}\N{WORD JOINER}"
    ),
    "topic of control characters": with_(topic="\x01\x7f\x1b\u0085"),
    "topic of combining marks only": with_(
        topic="\N{COMBINING ACUTE ACCENT}\N{COMBINING GRAVE ACCENT}\N{COMBINING ENCLOSING CIRCLE}"
    ),
    "topic of spacing combining marks only": with_(topic="\u093e\u093f\u0940"),
    "topic of invisibles padded with whitespace": with_(
        topic="  \N{ZERO WIDTH SPACE}\N{ZERO WIDTH NO-BREAK SPACE}\t\N{ZERO WIDTH SPACE}  "
    ),
    "topic of hangul fillers only": with_(topic="\N{HANGUL FILLER}" * 5),
    "topic of blank braille patterns only": with_(topic="\N{BRAILLE PATTERN BLANK}" * 5),
    "topic of two letters and a zero-width space": with_(topic="a\N{ZERO WIDTH SPACE}b"),
    "topic of two letters and a hangul filler": with_(topic="ab\N{HANGUL FILLER}"),
    "topic of two letters and a blank braille pattern": with_(topic="\N{BRAILLE PATTERN BLANK}ab"),
    "topic of two letters around a space": with_(topic="a b"),
    "topic with NUL": with_(topic="Road\x00signs"),
    "instructions with NUL": with_(instructions="Focus\x00"),
    "image_occlusion alone with images": with_(noteTypes=["image_occlusion"], includeImages=True),
    "every registered note type with images": with_(noteTypes=REGISTERED_NOTE_TYPES, includeImages=True),
}

ADVERSARIAL_LANGUAGE_TAGS = {
    "many variants then garbage": ("de", "-12345", 20_000, "!"),
    "many extensions then garbage": ("en", "-a-bb", 20_000, "!"),
    "many private use subtags then garbage": ("x", "-a", 40_000, "!"),
    "many extlang-sized subtags": ("zh", "-abc", 40_000, ""),
}


UNPARSEABLE_BODIES: dict[str, str | bytes] = {
    "cardCount beyond the integer digit limit": '{"topic": "Road signs", "language": "ru", "cardCount": '
    + "9" * 5000
    + "}",
    "truncated json": '{"topic": "Road signs", "language": "ru", "cardCount": ',
    "invalid utf-8": b'{"topic": "Road \xff signs", "language": "ru", "cardCount": 40}',
    "nesting beyond the recursion limit": '{"topic": ' + "[" * 100_000 + "]" * 100_000 + "}",
}


@pytest.mark.parametrize("payload", ACCEPTED_PAYLOADS.values(), ids=ACCEPTED_PAYLOADS.keys())
def test_payload_the_spec_accepts_is_accepted(payload: dict[str, object]) -> None:
    assert spec_errors("GenerationRequest", payload) == []

    assert_created(post(build_client(Harness()), payload))


@pytest.mark.parametrize("payload", SPEC_AND_SERVER_REJECT.values(), ids=SPEC_AND_SERVER_REJECT.keys())
def test_payload_the_spec_rejects_is_validation_failed(payload: object) -> None:
    assert spec_errors("GenerationRequest", payload) != []

    assert_validation_failed(post(build_client(Harness()), payload))


@pytest.mark.parametrize("payload", SERVER_ONLY_REJECT.values(), ids=SERVER_ONLY_REJECT.keys())
def test_rules_beyond_the_schema_are_validation_failed(payload: dict[str, object]) -> None:
    assert_validation_failed(post(build_client(Harness()), payload))


@pytest.mark.parametrize(
    ("primary", "subtag", "repeats", "tail"),
    ADVERSARIAL_LANGUAGE_TAGS.values(),
    ids=ADVERSARIAL_LANGUAGE_TAGS.keys(),
)
def test_pathological_language_tag_is_rejected_quickly(
    primary: str, subtag: str, repeats: int, tail: str
) -> None:
    client = build_client(Harness())

    def posting(count: int) -> Callable[[], httpx2.Response]:
        payload = with_(language=primary + subtag * count + tail)
        return lambda: post(client, payload)

    whole = posting(repeats)

    shorter_tag, whole_tag = cpu_costs(posting(repeats // LINEAR_COST_SCALE), whole)

    assert whole_tag < shorter_tag * MAX_LINEAR_COST_GROWTH
    assert_validation_failed(whole())


@pytest.mark.parametrize("content", UNPARSEABLE_BODIES.values(), ids=UNPARSEABLE_BODIES.keys())
def test_unparseable_body_is_validation_failed_not_internal_error(content: str | bytes) -> None:
    harness = Harness()

    response = build_client(harness).post(
        ENDPOINT, content=content, headers={**VALID_HEADERS, "content-type": "application/json"}
    )

    assert_validation_failed(response)
    assert harness.store.jobs == {}


def test_note_type_without_a_field_shape_is_validation_failed(monkeypatch: pytest.MonkeyPatch) -> None:
    unregister(monkeypatch, NoteType.CLOZE)

    assert_validation_failed(post(build_client(Harness()), with_(noteTypes=["basic", "cloze"])))


def test_rejected_request_creates_and_enqueues_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    unregister(monkeypatch, NoteType.CLOZE)
    harness = Harness()

    post(build_client(harness), with_(noteTypes=["cloze"]))

    assert harness.store.jobs == {}
    assert harness.queue.enqueued == []


@pytest.mark.parametrize("include_images", [False, True], ids=["without images", "with images"])
def test_image_occlusion_creates_and_enqueues_nothing(*, include_images: bool) -> None:
    harness = Harness()

    response = post(build_client(harness), with_(noteTypes=["image_occlusion"], includeImages=include_images))

    assert_validation_failed(response)
    assert harness.store.jobs == {}
    assert harness.queue.enqueued == []


def test_topic_is_stored_trimmed() -> None:
    harness = Harness()

    body = post(build_client(harness), with_(topic="  Road signs \n")).json()

    assert harness.store.requests[UUID(body["jobId"])].topic == "Road signs"


def test_defaults_are_applied_to_the_stored_request() -> None:
    harness = Harness()

    body = post(build_client(harness), MINIMAL).json()

    stored = harness.store.requests[UUID(body["jobId"])]
    assert stored.note_types == ("basic",)
    assert stored.include_images is False
    assert stored.instructions is None


def test_an_omitted_difficulty_is_stored_as_none_rather_than_a_level() -> None:
    harness = Harness()

    body = post(build_client(harness), MINIMAL).json()

    assert harness.store.requests[UUID(body["jobId"])].difficulty is None


def test_a_spelled_out_difficulty_is_stored_as_given() -> None:
    harness = Harness()

    body = post(build_client(harness), with_(difficulty="advanced")).json()

    assert harness.store.requests[UUID(body["jobId"])].difficulty == "advanced"


def test_created_job_is_queued_with_an_offset_timestamp_and_a_quota() -> None:
    response = post(build_client(Harness()), MINIMAL)

    assert_created(response)
    body = response.json()
    assert body["status"] == "queued"
    assert body["createdAt"].endswith("Z")
    assert set(body["quota"]) == {"limit", "remaining", "resetsAt"}


def test_created_job_reports_the_quota_left_after_it() -> None:
    harness = Harness()

    body = post(build_client(harness), MINIMAL).json()

    assert body["quota"]["limit"] == QUOTA_LIMIT
    assert body["quota"]["remaining"] == QUOTA_LIMIT - 1


def test_exhausted_quota_is_a_429_with_when_to_retry() -> None:
    harness = Harness()
    harness.quota.per_client = 0

    response = post(build_client(harness), MINIMAL)

    assert_problem(response, HTTPStatus.TOO_MANY_REQUESTS, "RATE_LIMITED")
    assert response.json()["retryAfterSeconds"] == QUOTA_RETRY_AFTER_SECONDS
    assert response.headers[RETRY_AFTER_HEADER] == str(QUOTA_RETRY_AFTER_SECONDS)
    assert harness.store.jobs == {}


def test_unreadable_quota_is_a_503_and_stores_nothing() -> None:
    harness = Harness()
    harness.quota.failure = UpstreamUnavailableError(1)

    response = post(build_client(harness), MINIMAL)

    assert_problem(response, HTTPStatus.SERVICE_UNAVAILABLE, "UPSTREAM_UNAVAILABLE")
    assert response.headers[RETRY_AFTER_HEADER] == "1"
    assert harness.store.jobs == {}


def test_backstop_counts_the_connection_address_not_a_forwarded_header() -> None:
    harness = Harness()
    client = build_client(harness)

    for key, forwarded in enumerate(("198.51.100.1", "198.51.100.2"), start=1):
        headers = {
            **VALID_HEADERS,
            "Idempotency-Key": str(UUID(int=key, version=4)),
            "X-Forwarded-For": forwarded,
        }
        assert_created(post(client, MINIMAL, headers))

    assert dict(harness.quota.used_by_address) == {TEST_CLIENT_ADDRESS: 2}


def test_connection_without_a_peer_address_shares_the_unknown_bucket() -> None:
    connection = Request({"type": "http", "method": "POST", "path": ENDPOINT, "headers": [], "client": None})

    assert address_of(connection) == UNKNOWN_ADDRESS


@pytest.mark.parametrize(
    "headers",
    [
        {"X-Client-Id": CLIENT_ID},
        {"Idempotency-Key": IDEMPOTENCY_KEY},
        {},
        {"Idempotency-Key": "not-a-uuid", "X-Client-Id": CLIENT_ID},
        {"Idempotency-Key": IDEMPOTENCY_KEY, "X-Client-Id": "not-a-uuid"},
        {"Idempotency-Key": "", "X-Client-Id": CLIENT_ID},
        {"Idempotency-Key": IDEMPOTENCY_KEY, "X-Client-Id": ""},
    ],
    ids=[
        "missing idempotency key",
        "missing client id",
        "missing both",
        "idempotency key not a uuid",
        "client id not a uuid",
        "idempotency key empty",
        "client id empty",
    ],
)
def test_missing_or_malformed_headers_are_validation_failed(headers: dict[str, str]) -> None:
    harness = Harness()

    assert_validation_failed(post(build_client(harness), MINIMAL, headers))
    assert harness.store.jobs == {}


NON_CANONICAL_UUIDS = {
    "uppercase": IDEMPOTENCY_KEY.upper(),
    "braced": f"{{{IDEMPOTENCY_KEY}}}",
    "urn": f"urn:uuid:{IDEMPOTENCY_KEY}",
    "unhyphenated": IDEMPOTENCY_KEY.replace("-", ""),
    "hyphens misplaced": IDEMPOTENCY_KEY.replace("-", "")[:4] + "-" + IDEMPOTENCY_KEY.replace("-", "")[4:],
    "extra hyphen": IDEMPOTENCY_KEY + "-",
}


@pytest.mark.parametrize("header", [IDEMPOTENCY_KEY_HEADER, CLIENT_ID_HEADER])
@pytest.mark.parametrize("value", NON_CANONICAL_UUIDS.values(), ids=NON_CANONICAL_UUIDS.keys())
def test_non_canonical_uuid_header_is_validation_failed(header: str, value: str) -> None:
    harness = Harness()

    response = post(build_client(harness), MINIMAL, {**VALID_HEADERS, header: value})

    assert_validation_failed(response)
    assert harness.store.jobs == {}


NON_V4_UUIDS = {
    "nil": "00000000-0000-0000-0000-000000000000",
    "max": "ffffffff-ffff-ffff-ffff-ffffffffffff",
    "version 1": "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
    "version 7": "01890a5d-ac96-774b-bcce-b302099a8057",
    "version 4 with the NCS variant": "2c9e8f7a-6b5d-4c3e-0f1a-0b9c8d7e6f5a",
    "version 4 with the Microsoft variant": "2c9e8f7a-6b5d-4c3e-cf1a-0b9c8d7e6f5a",
}


@pytest.mark.parametrize("header", [IDEMPOTENCY_KEY_HEADER, CLIENT_ID_HEADER])
@pytest.mark.parametrize("value", NON_V4_UUIDS.values(), ids=NON_V4_UUIDS.keys())
def test_canonical_uuid_header_that_is_not_version_4_is_validation_failed(header: str, value: str) -> None:
    harness = Harness()

    response = post(build_client(harness), MINIMAL, {**VALID_HEADERS, header: value})

    assert_validation_failed(response)
    assert harness.store.jobs == {}


def test_replaying_the_same_key_for_the_same_client_returns_the_same_job() -> None:
    harness = Harness()
    client = build_client(harness)

    first = post(client, MINIMAL)
    replay = post(client, MINIMAL)

    assert_created(replay)
    assert replay.json()["jobId"] == first.json()["jobId"]
    assert replay.json()["createdAt"] == first.json()["createdAt"]
    assert len(harness.store.jobs) == 1


EQUIVALENT_REPLAYS: dict[str, dict[str, object]] = {
    "fields reordered": {"cardCount": 40, "language": "ru", "topic": "Road signs"},
    "defaults spelled out": with_(noteTypes=["basic"], includeImages=False),
    "topic padded with whitespace": with_(topic="  Road signs\n"),
}


@pytest.mark.parametrize("replay", EQUIVALENT_REPLAYS.values(), ids=EQUIVALENT_REPLAYS.keys())
def test_replaying_an_equivalent_body_returns_the_same_job(replay: dict[str, object]) -> None:
    harness = Harness()
    client = build_client(harness)

    first = post(client, MINIMAL)
    second = post(client, replay)

    assert_created(second)
    assert second.json()["jobId"] == first.json()["jobId"]


DIFFERENT_REPLAYS: dict[str, tuple[dict[str, object], dict[str, object]]] = {
    "topic": (MINIMAL, with_(topic="A different topic")),
    "topic case": (MINIMAL, with_(topic="road signs")),
    "language": (MINIMAL, with_(language="en")),
    "language case": (MINIMAL, with_(language="RU")),
    "cardCount": (MINIMAL, with_(cardCount=41)),
    "difficulty": (MINIMAL, with_(difficulty="advanced")),
    "noteTypes": (MINIMAL, with_(noteTypes=["cloze"])),
    "noteTypes order": (with_(noteTypes=["basic", "cloze"]), with_(noteTypes=["cloze", "basic"])),
    "includeImages": (MINIMAL, with_(includeImages=True)),
    "instructions added": (MINIMAL, with_(instructions="Focus on warning signs")),
    "instructions empty": (MINIMAL, with_(instructions="")),
}


@pytest.mark.parametrize(("original", "replay"), DIFFERENT_REPLAYS.values(), ids=DIFFERENT_REPLAYS.keys())
def test_replaying_the_key_with_a_different_body_is_a_conflict(
    original: dict[str, object], replay: dict[str, object]
) -> None:
    harness = Harness()
    client = build_client(harness)
    first = post(client, original)

    response = post(client, replay)

    assert_problem(response, HTTPStatus.CONFLICT, "IDEMPOTENCY_KEY_CONFLICT")
    assert list(harness.store.jobs) == [UUID(first.json()["jobId"])]
    assert harness.queue.enqueued == [UUID(first.json()["jobId"])]


def test_reusing_a_key_whose_saved_request_no_longer_validates_is_a_conflict_not_a_500() -> None:
    harness = Harness()
    client = build_client(harness)
    first = UUID(post(client, MINIMAL).json()["jobId"])
    harness.store.unreadable.add(first)

    response = post(client, with_(topic="Something else"))

    assert_problem(response, HTTPStatus.CONFLICT, "IDEMPOTENCY_KEY_CONFLICT")
    assert harness.queue.enqueued == [first]


def test_original_body_still_replays_after_a_conflict() -> None:
    harness = Harness()
    client = build_client(harness)
    first = post(client, MINIMAL)

    post(client, with_(topic="A different topic"))
    replay = post(client, MINIMAL)

    assert_created(replay)
    assert replay.json()["jobId"] == first.json()["jobId"]


def test_unknown_route_is_route_not_found() -> None:
    response = build_client(Harness()).post(f"{API_PREFIX}/generation", json=MINIMAL, headers=VALID_HEADERS)

    assert_problem(response, HTTPStatus.NOT_FOUND, "ROUTE_NOT_FOUND")


def test_wrong_method_on_an_existing_route_is_method_not_allowed() -> None:
    harness = Harness()

    response = build_client(harness).put(ENDPOINT, json=MINIMAL, headers=VALID_HEADERS)

    assert_problem(response, HTTPStatus.METHOD_NOT_ALLOWED, "METHOD_NOT_ALLOWED")
    assert response.headers["allow"] == "POST"
    assert harness.store.jobs == {}


def test_same_key_from_a_different_client_is_a_different_job() -> None:
    harness = Harness()
    client = build_client(harness)

    first = post(client, MINIMAL)
    other = post(client, MINIMAL, {"Idempotency-Key": IDEMPOTENCY_KEY, "X-Client-Id": OTHER_CLIENT_ID})

    assert_created(other)
    assert other.json()["jobId"] != first.json()["jobId"]
    assert len(harness.store.jobs) == 2


def test_topic_the_policy_rejects_is_a_422_problem_the_spec_declares() -> None:
    harness = Harness()
    harness.moderator.outcome = False

    response = post(build_client(harness), MINIMAL)

    assert "422" in declared_responses("/generations", "post")
    assert_problem(response, HTTPStatus.UNPROCESSABLE_ENTITY, "TOPIC_REJECTED")
    assert "retryAfterSeconds" not in response.json()
    assert RETRY_AFTER_HEADER not in response.headers
    assert harness.store.jobs == {}
    assert harness.queue.enqueued == []


def test_rejected_topic_problem_does_not_echo_the_topic() -> None:
    harness = Harness()
    harness.moderator.outcome = False
    topic = "a topic that must not be echoed back"

    response = post(build_client(harness), with_(topic=topic))

    assert topic not in response.text


def test_classifier_outage_is_a_503_with_when_to_retry_and_stores_nothing() -> None:
    harness = Harness()
    harness.moderator.outcome = UpstreamUnavailableError(5)

    response = post(build_client(harness), MINIMAL)

    assert "503" in declared_responses("/generations", "post")
    assert_problem(response, HTTPStatus.SERVICE_UNAVAILABLE, "UPSTREAM_UNAVAILABLE")
    assert response.json()["retryAfterSeconds"] == 5
    assert response.headers[RETRY_AFTER_HEADER] == "5"
    assert harness.store.jobs == {}
    assert harness.quota.used_by_client[UUID(CLIENT_ID)] == 0


def test_body_the_spec_rejects_is_refused_before_the_topic_is_screened() -> None:
    harness = Harness()

    response = post(build_client(harness), with_(topic="ab"))

    assert_validation_failed(response)
    assert harness.moderator.screened == []


DOCUMENT_PAYLOAD = {"documentId": str(DOCUMENT_ID), "language": "ru", "cardCount": 40}
DOCUMENT_SOURCE_REJECTED: dict[str, object] = {
    "both topic and documentId": {**DOCUMENT_PAYLOAD, "topic": "Road signs"},
    "neither topic nor documentId": without("topic"),
    "documentId null": {**DOCUMENT_PAYLOAD, "documentId": None},
    "topic null next to documentId": {**DOCUMENT_PAYLOAD, "topic": None},
    "documentId not a uuid": {**DOCUMENT_PAYLOAD, "documentId": "lecture.pdf"},
    "documentId as a number": {**DOCUMENT_PAYLOAD, "documentId": 42},
}
SERVER_ONLY_DOCUMENT_ID_REJECTED = {
    "uppercase": str(DOCUMENT_ID).upper(),
    "braces": f"{{{DOCUMENT_ID}}}",
    "unhyphenated": DOCUMENT_ID.hex,
    "version 1": "6e1d8b2f-4c3a-1d9e-8f7a-2b3c4d5e6f70",
    "nil": "00000000-0000-0000-0000-000000000000",
}


def harness_holding_the_document() -> Harness:
    harness = Harness()
    harness.documents.keep(replace(UPLOADED_DOCUMENT, client_id=UUID(CLIENT_ID)))
    return harness


@pytest.mark.parametrize(
    "payload",
    [DOCUMENT_PAYLOAD, {**DOCUMENT_PAYLOAD, "instructions": "Only chapter two", "includeImages": True}],
    ids=["minimal", "with instructions and images"],
)
def test_request_naming_an_uploaded_document_instead_of_a_topic_is_accepted(
    payload: dict[str, object],
) -> None:
    harness = harness_holding_the_document()

    response = post(build_client(harness), payload)

    assert spec_errors("GenerationRequest", payload) == []
    assert_created(response)
    [stored] = harness.store.requests.values()
    assert stored.document_id == DOCUMENT_ID
    assert stored.topic is None


@pytest.mark.parametrize("payload", DOCUMENT_SOURCE_REJECTED.values(), ids=DOCUMENT_SOURCE_REJECTED.keys())
def test_request_without_exactly_one_source_is_rejected_by_the_spec_and_the_server(payload: object) -> None:
    harness = harness_holding_the_document()

    response = post(build_client(harness), payload)

    assert spec_errors("GenerationRequest", payload) != []
    assert_validation_failed(response)
    assert harness.store.jobs == {}


@pytest.mark.parametrize(
    "document_id", SERVER_ONLY_DOCUMENT_ID_REJECTED.values(), ids=SERVER_ONLY_DOCUMENT_ID_REJECTED.keys()
)
def test_document_id_outside_the_canonical_uuid_v4_form_is_validation_failed(document_id: str) -> None:
    harness = harness_holding_the_document()

    assert_validation_failed(post(build_client(harness), {**DOCUMENT_PAYLOAD, "documentId": document_id}))
    assert harness.documents.lookups == []


@pytest.mark.parametrize("held_by", ["nobody", "another client"])
def test_document_the_client_cannot_use_is_a_declared_404_that_spends_no_quota(held_by: str) -> None:
    harness = Harness()
    if held_by == "another client":
        harness.documents.keep(replace(UPLOADED_DOCUMENT, client_id=UUID(OTHER_CLIENT_ID)))

    response = post(build_client(harness), DOCUMENT_PAYLOAD)

    assert_problem(response, HTTPStatus.NOT_FOUND, "DOCUMENT_NOT_FOUND")
    assert "404" in declared_responses("/generations", "post")
    assert harness.quota.used_by_client[UUID(CLIENT_ID)] == 0


@pytest.mark.parametrize(
    "payload",
    [{**DOCUMENT_PAYLOAD, "topic": "Road signs"}, without("topic")],
    ids=["both", "neither"],
)
def test_body_schema_itself_requires_exactly_one_source_before_the_domain_sees_it(payload: object) -> None:
    with pytest.raises(ValidationError, match="exactly one of topic and documentId"):
        generations.GenerationRequestBody.model_validate(payload)


@pytest.mark.parametrize(
    "payload",
    [
        with_(noteTypes=["image_occlusion"], includeImages=True),
        with_(noteTypes=["basic", "image_occlusion"], includeImages=True),
        with_(noteTypes=REGISTERED_NOTE_TYPES, includeImages=True),
    ],
    ids=["alone", "with another type", "every registered type"],
)
def test_image_occlusion_with_images_is_accepted_when_the_server_has_a_vision_provider(
    payload: dict[str, object],
) -> None:
    harness = Harness(occlusion_enabled=True)

    response = post(build_client(harness), payload)

    assert_created(response)
    assert len(harness.queue.enqueued) == 1


@pytest.mark.parametrize(
    "payload",
    [with_(noteTypes=["image_occlusion"], includeImages=False), with_(noteTypes=["image_occlusion"])],
    ids=["false", "omitted"],
)
def test_image_occlusion_without_images_is_refused_even_with_a_vision_provider(
    payload: dict[str, object],
) -> None:
    harness = Harness(occlusion_enabled=True)

    assert_validation_failed(post(build_client(harness), payload))
    assert harness.store.jobs == {}


def test_replay_of_an_occlusion_request_after_vision_was_switched_off_is_validation_failed() -> None:
    enabled = Harness(occlusion_enabled=True)
    payload = with_(noteTypes=["image_occlusion"], includeImages=True)
    assert_created(post(build_client(enabled), payload))
    disabled = Harness(enabled.store, enabled.queue, occlusion_enabled=False)

    assert_validation_failed(post(build_client(disabled), payload))


def test_reusing_the_key_of_an_occlusion_request_for_another_body_is_a_conflict() -> None:
    harness = Harness(occlusion_enabled=True)
    client = build_client(harness)
    assert_created(post(client, with_(noteTypes=["image_occlusion"], includeImages=True)))

    response = post(client, MINIMAL)

    assert response.status_code == HTTPStatus.CONFLICT
    assert response.json()["code"] == "IDEMPOTENCY_KEY_CONFLICT"
