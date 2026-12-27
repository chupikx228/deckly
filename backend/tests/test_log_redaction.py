import asyncio
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, replace
from datetime import timedelta
from http import HTTPStatus
from pathlib import Path
from uuid import UUID, uuid4

import httpx2
import pytest
from arq.connections import ArqRedis
from redis.exceptions import RedisError

from deckly.application.exceptions import UpstreamUnavailableError
from deckly.application.ports import JobTransition
from deckly.domain.job import GenerationJob, JobStage
from deckly.domain.notes.note_type import NoteType
from deckly.domain.source import SourceQuery
from deckly.infrastructure.health import BoundedProbe, Dependency
from deckly.infrastructure.llm.client import LlmEndpoint, LlmRejectedError, LlmResponseError
from deckly.infrastructure.llm.deepseek_client import DeepSeekLlmClient
from deckly.infrastructure.log_redaction import redacted_traceback, type_name
from deckly.infrastructure.moderation.moderator import LlmTopicModerator
from deckly.infrastructure.observability import exposition
from deckly.infrastructure.provider_errors import ProviderAnswer, body_error_code, error_token
from deckly.infrastructure.provider_faults import UpstreamFaultRetriever
from deckly.infrastructure.queue import ArqJobQueue
from deckly.infrastructure.search.client import SearchRejectedError
from deckly.infrastructure.transcription.client import TranscriptionResponseError
from deckly.worker.settings import run_housekeeping
from tests.application.test_generate_from_recording import harness_with_recording, queued
from tests.application.test_run_generation_cache import run, submit
from tests.documents import (
    DocumentHarness,
    InMemoryDocumentStorage,
    InMemoryDocumentStore,
    LosesPutResponse,
    document,
    pdf_bytes,
    storage_outage,
)
from tests.domain.builders import T0
from tests.fakes import (
    FakeLlmClient,
    Harness,
    InMemoryJobHousekeeping,
    InMemoryJobStore,
    fresh_metrics,
    generation_request,
    job_id,
    scope,
)
from tests.infrastructure.test_recording_transcriber import decoding, lecture
from tests.logs import captured_json_logs
from tests.test_worker_settings import document_retention, housekeeping_context
from tests.transcription import (
    InMemoryTranscriptCache,
    ScriptedTranscriptionClient,
    caching,
    recording,
    transcriber_with,
)

pytestmark = pytest.mark.anyio


@dataclass(frozen=True, slots=True)
class Case:
    marker: str
    tmp_path: Path
    monkeypatch: pytest.MonkeyPatch


type Scenario = Callable[[Case], Awaitable[None]]

DOCUMENT_KEY = "documents/00000000-0000-4000-8000-000000000001"


def echoing(marker: str) -> LlmRejectedError:
    error = LlmRejectedError(f"Anthropic answered 400: your prompt was {marker}")
    error.__cause__ = ValueError(marker)
    error.add_note(marker)
    return error


async def moderation(case: Case) -> None:
    llm = FakeLlmClient(echoing(case.marker))
    with pytest.raises(UpstreamUnavailableError):
        await LlmTopicModerator(llm=llm).allows(generation_request(), None)


async def provider_fault(case: Case) -> None:
    class Failing:
        async def retrieve(self, job_id: UUID, query: SourceQuery) -> tuple[()]:
            del job_id, query
            message = f"Tavily answered 400: {case.marker}"
            raise SearchRejectedError(message)

    with pytest.raises(UpstreamUnavailableError):
        await UpstreamFaultRetriever(Failing()).retrieve(uuid4(), SourceQuery(topic="t", language="en"))


async def failed_generation(case: Case) -> None:
    harness = Harness()
    harness.providers.failures[JobStage.GENERATING_CARDS] = echoing(case.marker)
    await run(harness, generation_request())


async def skipped_media(case: Case) -> None:
    harness = Harness()
    harness.providers.failures[JobStage.FETCHING_MEDIA] = echoing(case.marker)
    await run(harness, replace(generation_request(), include_images=True, note_types=(NoteType.BASIC,)))


async def broken_cache(case: Case) -> None:
    harness = Harness()
    harness.cache.read_failure = RuntimeError(case.marker)
    harness.cache.write_failure = RuntimeError(case.marker)
    await run(harness, generation_request())


async def unrecorded_progress(case: Case) -> None:
    harness = harness_with_recording()
    harness.documents.reports = (0.25,)
    stored_id = await queued(harness)
    update = harness.store.update
    failing = {"on": False}

    async def flaky(job_id: UUID, transition: JobTransition) -> GenerationJob | None:
        if failing["on"]:
            raise TimeoutError(case.marker)
        return await update(job_id, transition)

    async def start_failing() -> None:
        failing["on"] = True

    async def recover() -> None:
        failing["on"] = False

    case.monkeypatch.setattr(harness.store, "update", flaky)
    harness.documents.during["parse"] = start_failing
    harness.documents.during["report"] = recover
    await harness.run(stored_id)


async def unrecorded_interruption(case: Case) -> None:
    harness = Harness()
    stored_id = await submit(harness, generation_request())

    async def broken(job_id: UUID, transition: JobTransition) -> GenerationJob | None:
        del job_id, transition
        raise RuntimeError(case.marker)

    async def interrupt() -> None:
        case.monkeypatch.setattr(harness.store, "update", broken)
        raise asyncio.CancelledError

    harness.providers.during[JobStage.GENERATING_CARDS] = interrupt
    with pytest.raises(asyncio.CancelledError):
        await harness.run(stored_id)


async def failed_housekeeping_step(case: Case) -> None:
    class Unreachable(InMemoryJobHousekeeping):
        async def stale(self, *_: object) -> tuple[UUID, ...]:
            raise ConnectionError(case.marker)

    store = InMemoryJobStore()
    retention = document_retention(InMemoryDocumentStore(), InMemoryDocumentStorage(), T0)
    await run_housekeeping(housekeeping_context(store, Unreachable(store), retention))


async def unswept_job(case: Case) -> None:
    class Unrestorable(InMemoryJobStore):
        async def update(self, job_id: UUID, transition: JobTransition) -> GenerationJob | None:
            del job_id, transition
            raise ValueError(case.marker)

    store = Unrestorable()
    await store.add(GenerationJob.queue(job_id(1), T0), generation_request(), scope())
    retention = document_retention(InMemoryDocumentStore(), InMemoryDocumentStorage(), T0)
    ctx = housekeeping_context(store, InMemoryJobHousekeeping(store), retention)
    await run_housekeeping(ctx)


async def undeleted_expired_document(case: Case) -> None:
    documents, storage = InMemoryDocumentStore(), InMemoryDocumentStorage()
    expired = document(1)
    documents.keep(expired)
    storage.undeletable[expired.storage_key] = RuntimeError(case.marker)
    await document_retention(documents, storage, T0 + timedelta(days=2))()


async def document_left_behind(case: Case) -> None:
    harness = DocumentHarness(storage=LosesPutResponse())
    harness.storage.undeletable[DOCUMENT_KEY] = RuntimeError(case.marker)
    with pytest.raises(UpstreamUnavailableError):
        await harness.send(pdf_bytes())


async def undiscarded_record(case: Case) -> None:
    harness = DocumentHarness()
    harness.storage.put_failure = storage_outage()
    harness.store.failures["discard"] = ConnectionError(case.marker)
    with pytest.raises(UpstreamUnavailableError):
        await harness.send(pdf_bytes())


async def broken_transcript_cache(case: Case) -> None:
    client = ScriptedTranscriptionClient(transcript=lecture((0, 30)))
    cache = InMemoryTranscriptCache(
        read_failure=RuntimeError(case.marker), write_failure=RuntimeError(case.marker)
    )
    await caching(transcriber_with(decoding(case.tmp_path), client), cache).parse(recording(), b"recording")


async def failed_transcription(case: Case) -> None:
    failure = TranscriptionResponseError(case.marker)
    failure.__cause__ = ValueError(case.marker)
    client = ScriptedTranscriptionClient(failure=failure)
    with pytest.raises(UpstreamUnavailableError):
        await transcriber_with(decoding(case.tmp_path), client).parse(recording(), b"recording")


async def unreachable_dependency(case: Case) -> None:
    async def check() -> None:
        raise RuntimeError(case.marker)

    health = BoundedProbe(Dependency(name="redis", check=check, failures=()), timeout_seconds=1)
    assert not await health.is_healthy()


async def unsignalled_abort(case: Case) -> None:
    class Failing(ArqRedis):
        async def zadd(self, *_: object, **__: object) -> int:
            raise RedisError(case.marker)

    pool = Failing()
    await ArqJobQueue(pool, command_timeout_seconds=1).abort(uuid4())
    await pool.aclose()


async def unavailable_metrics_port(case: Case) -> None:
    def busy(*_: object, **__: object) -> None:
        raise OSError(case.marker)

    case.monkeypatch.setattr(exposition, "start_http_server", busy)
    exposition.serve_metrics(fresh_metrics(), "127.0.0.1", 0)


SCENARIOS: tuple[tuple[str, Scenario], ...] = (
    ("moderation_failed", moderation),
    ("provider_fault", provider_fault),
    ("generation_failed", failed_generation),
    ("media_skipped", skipped_media),
    ("generation_cache_read_failed", broken_cache),
    ("generation_cache_write_failed", broken_cache),
    ("generation_progress_not_recorded", unrecorded_progress),
    ("generation_interruption_not_recorded", unrecorded_interruption),
    ("housekeeping_step_failed", failed_housekeeping_step),
    ("stale_job_not_swept", unswept_job),
    ("document_object_not_deleted", undeleted_expired_document),
    ("document_left_for_sweep", document_left_behind),
    ("document_not_discarded", undiscarded_record),
    ("transcript_cache_read_failed", broken_transcript_cache),
    ("transcript_cache_write_failed", broken_transcript_cache),
    ("recording_transcription_failed", failed_transcription),
    ("dependency_unreachable", unreachable_dependency),
    ("job_abort_not_signalled", unsignalled_abort),
    ("worker_metrics_unavailable", unavailable_metrics_port),
)


@pytest.mark.parametrize(("event", "scenario"), SCENARIOS, ids=[event for event, _ in SCENARIOS])
async def test_a_failure_that_echoes_request_text_is_logged_without_it(
    event: str, scenario: Scenario, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    marker = f"echoed{uuid4().hex}"

    with captured_json_logs() as logs:
        await scenario(Case(marker=marker, tmp_path=tmp_path, monkeypatch=monkeypatch))

    lines = logs.named(event)
    assert lines
    assert all("Traceback" in str(line["exception"]) for line in lines)
    assert marker not in logs.text


@pytest.mark.parametrize(
    ("code", "kept"),
    [
        ("invalid_request_error", True),
        ("insufficient-balance.v2", True),
        ("a" * 64, True),
        ("a" * 65, False),
        ("", False),
        ("INVALID_ARGUMENT", False),
        ("your prompt was road signs", False),
        ("road_signs\n", False),
        ("дорога", False),
        (402, False),
        (None, False),
    ],
)
def test_only_a_short_lowercase_token_is_kept_as_a_provider_code(code: object, *, kept: bool) -> None:
    assert error_token(code) == (code if kept else None)


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        ({"error": {"code": "invalid_request_error", "type": "unknown_error"}}, "invalid_request_error"),
        ({"error": {"code": None, "type": "billing_error"}}, "billing_error"),
        ({"error": {"code": "Not A Token", "type": "billing_error"}}, "billing_error"),
        ({"type": "error", "error": {"type": "overloaded_error"}}, "overloaded_error"),
        ({"error": "road signs"}, None),
        ({"detail": {"error": "road signs"}}, None),
        ([], None),
        (None, None),
    ],
)
def test_the_provider_code_comes_from_the_error_object_of_the_body(
    payload: object, expected: str | None
) -> None:
    assert body_error_code(payload) == expected


async def test_a_real_provider_answer_is_logged_with_status_and_code_but_none_of_its_text() -> None:
    marker = f"echoed{uuid4().hex}"
    body = {"error": {"message": f"bad prompt {marker}", "code": "invalid_request_error"}}
    client = DeepSeekLlmClient(
        LlmEndpoint(
            base_url="https://api.deepseek.test",
            api_key="key",
            model="model",
            max_output_tokens=100,
            timeout_seconds=1,
        ),
        httpx2.MockTransport(lambda _: httpx2.Response(HTTPStatus.BAD_REQUEST, json=body)),
    )

    with captured_json_logs() as logs, pytest.raises(UpstreamUnavailableError):
        await LlmTopicModerator(llm=client).allows(generation_request(marker), None)
    await client.aclose()

    [line] = logs.named("moderation_failed")
    assert "LlmRejectedError status=400 code=invalid_request_error" in str(line["exception"])
    assert marker not in logs.text


def raised[Failure: BaseException](error: Failure) -> Failure:
    try:
        raise error
    except type(error):
        return error


def test_the_whole_chain_keeps_types_and_frames_and_loses_every_message() -> None:
    markers = [f"echoed{uuid4().hex}" for _ in range(4)]
    context = raised(KeyError(markers[0]))
    cause = raised(LlmResponseError(markers[1]))
    cause.__context__ = context
    grouped = raised(ExceptionGroup(markers[2], [raised(OSError(markers[3]))]))
    grouped.__cause__ = cause

    text = redacted_traceback(grouped)

    assert not [marker for marker in markers if marker in text]
    order = [text.index(name) for name in ("KeyError", "LlmResponseError", "ExceptionGroup", "OSError")]
    assert order == sorted(order)
    assert "During handling" in text
    assert "direct cause" in text
    assert "in raised" in text


def test_a_suppressed_context_stays_out_and_a_cycle_ends() -> None:
    hidden = raised(KeyError("hidden"))
    first, second = raised(ValueError()), raised(TypeError())
    first.__cause__, second.__cause__ = second, first
    suppressed = raised(OSError())
    suppressed.__context__, suppressed.__suppress_context__ = hidden, True

    assert "KeyError" not in redacted_traceback(suppressed)
    assert redacted_traceback(first).count("ValueError") == 1


@pytest.mark.parametrize(
    "emit",
    [
        lambda logger, error: logger.error("job %s failed, %s", "id", error),
        lambda logger, error: logger.error("failed: %(error)s", {"error": error}),
        lambda logger, error: logger.error("failed %r", [error]),
        lambda logger, error: logger.error(error),
        lambda logger, error: logger.error("failed", extra={"cause": error}),
        lambda logger, error: logger.error("failed", extra={"causes": {"first": [error]}}),
        lambda logger, error: logger.error("failed", extra={"extra": {"prompt": str(error)}}),
    ],
    ids=["argument", "mapping", "container", "message", "field", "nested field", "arq extra"],
)
def test_an_exception_handed_to_a_log_call_is_replaced_by_its_type(
    emit: Callable[[logging.Logger, Exception], None],
) -> None:
    marker = f"echoed{uuid4().hex}"
    error = echoing(marker)
    logger = logging.getLogger("tests.redaction")

    with captured_json_logs() as logs:
        emit(logger, error)

    assert len(logs.lines()) == 1
    assert marker not in logs.text


def test_a_type_outside_builtins_is_named_with_its_module() -> None:
    assert type_name(ValueError()) == "ValueError"
    assert type_name(LlmRejectedError()) == "deckly.infrastructure.llm.client.LlmRejectedError"
    assert not isinstance(ValueError(), ProviderAnswer)
