import asyncio
import os
import platform
import stat
import sys
import tempfile
import time
import zlib
from collections.abc import Callable
from dataclasses import replace
from pathlib import Path

import pytest

from deckly.application.exceptions import EncryptedDocumentError, UnreadableDocumentError
from deckly.config import DEFAULT_DOCUMENT_PARSE_KILL_BYTES, DEFAULT_DOCUMENT_PARSE_LIMIT_BYTES
from deckly.infrastructure.documents import pdf, pdf_process
from deckly.infrastructure.documents.pdf_guard import DEADLINE_EXIT, LINUX, MEMORY_CEILING_EXIT
from deckly.infrastructure.documents.pdf_process import (
    PdfExtractorInvocation,
    PdfParseReason,
    SubprocessPdfReader,
)
from deckly.infrastructure.documents.units import UnitsRead
from deckly.infrastructure.gate import MeteredGate
from deckly.infrastructure.observability.metrics import DOCUMENT_PARSE_GATE
from tests.document_files import (
    MIB,
    TOPIC_TEXT,
    aes_256_pdf,
    ascii85_run_length_pdf,
    busy_operators_pdf,
    compressed_nested_arrays_pdf,
    encrypted_pdf,
    filtered_stream,
    nested_arrays_pdf,
    streams_pdf,
    text_pdf,
)
from tests.documents import InProcessPdfReader, document, pdf_bytes
from tests.fakes import fresh_metrics
from tests.logs import captured_json_logs

pytestmark = pytest.mark.anyio

MAX_CHARACTERS = 4000
DEADLINE_SECONDS = 30.0
INVOCATION = PdfExtractorInvocation(
    max_characters=MAX_CHARACTERS,
    deadline_seconds=DEADLINE_SECONDS,
    kill_bytes=DEFAULT_DOCUMENT_PARSE_KILL_BYTES,
    limit_bytes=DEFAULT_DOCUMENT_PARSE_LIMIT_BYTES,
)
DOCUMENT_ID = document(1).document_id
SECOND_TEXT = "A diamond marks a priority road. A white bar on red means no entry for any vehicle."
REPEATED_STREAM_CEILING_SECONDS = 5.0
KILLED_CHILD_CEILING_SECONDS = 20.0
NO_OPEN_KEY = ""
FAKE_OPEN_KEY = "fake-open-key"
FAKE_EDIT_KEY = "fake-edit-key"
LEAKED_TEXT = "the patient's diagnosis"
RECORD_PID = "import os, sys, time; open({path!r}, 'w').write(str(os.getpid())); "


@pytest.fixture
def scratch(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    directory = tmp_path / "scratch"
    directory.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(directory))
    return directory


def running(invocation: PdfExtractorInvocation, slots: int = 2) -> SubprocessPdfReader:
    metrics = fresh_metrics()
    gate = MeteredGate(asyncio.Semaphore(slots), DOCUMENT_PARSE_GATE, metrics, time.monotonic)
    return SubprocessPdfReader(invocation=invocation, gate=gate, metrics=metrics)


def reader(deadline_seconds: float = DEADLINE_SECONDS) -> SubprocessPdfReader:
    return running(replace(INVOCATION, deadline_seconds=deadline_seconds))


def scripted(script: str, deadline_seconds: float = DEADLINE_SECONDS, slots: int = 2) -> SubprocessPdfReader:
    command = (sys.executable, "-I", "-c", script)
    return running(replace(INVOCATION, deadline_seconds=deadline_seconds, command=command), slots)


def parses(refusing: SubprocessPdfReader) -> dict[str, float]:
    return {
        sample.labels["reason"]: sample.value
        for metric in refusing.metrics.pdf_parses.collect()
        for sample in metric.samples
        if sample.name.endswith("_total")
    }


async def refusal(
    refusing: SubprocessPdfReader, content: bytes = b""
) -> tuple[UnreadableDocumentError, dict[str, object]]:
    with captured_json_logs() as logs, pytest.raises(UnreadableDocumentError) as raised:
        await refusing.read(DOCUMENT_ID, content)
    [line] = logs.named("pdf_parse_refused")
    assert LEAKED_TEXT not in logs.text
    assert parses(refusing) == {str(line["reason"]): 1}
    return raised.value, line


def process_exists(process_id: int) -> bool:
    try:
        os.kill(process_id, 0)
    except ProcessLookupError:
        return False
    return True


def wait_for_pid(path: Path, timeout_seconds: float = 10) -> int:
    expires_at = time.monotonic() + timeout_seconds
    while time.monotonic() < expires_at and not (path.exists() and path.read_text()):
        time.sleep(0.01)
    return int(path.read_text())


def is_gone(process_id: int, timeout_seconds: float = 5) -> bool:
    expires_at = time.monotonic() + timeout_seconds
    while time.monotonic() < expires_at and process_exists(process_id):
        time.sleep(0.01)
    return not process_exists(process_id)


def leftovers(directory: Path) -> list[Path]:
    return list(directory.iterdir())


def same_directory(left: Path, right: Path) -> bool:
    return left.resolve() == right.resolve()


async def in_process(content: bytes) -> UnitsRead:
    return await InProcessPdfReader(MAX_CHARACTERS, DEADLINE_SECONDS).read(DOCUMENT_ID, content)


@pytest.mark.parametrize(
    "content",
    [
        text_pdf(TOPIC_TEXT, None, SECOND_TEXT),
        text_pdf(*([TOPIC_TEXT] * 60)),
        text_pdf('\u00e9\u00fc\\ (quoted) "text"', TOPIC_TEXT),
        encrypted_pdf(text_pdf(TOPIC_TEXT), user_password=NO_OPEN_KEY, owner_password=FAKE_EDIT_KEY),
        text_pdf(None),
        busy_operators_pdf(1000),
    ],
    ids=["pages", "over the character budget", "escapes", "owner password", "blank", "operators"],
)
async def test_child_reads_exactly_what_the_same_code_reads_in_process(scratch: Path, content: bytes) -> None:
    reading = reader()

    assert await reading.read(DOCUMENT_ID, content) == await in_process(content)
    assert parses(reading) == {PdfParseReason.OK: 1}
    assert leftovers(scratch) == []


async def test_password_and_unsupported_cipher_stay_encrypted_across_the_process_boundary() -> None:
    locked = encrypted_pdf(text_pdf(TOPIC_TEXT), user_password=FAKE_OPEN_KEY, owner_password=FAKE_EDIT_KEY)
    for content in (locked, aes_256_pdf()):
        error, line = await refusal(reader(), content)

        assert isinstance(error, EncryptedDocumentError)
        assert line["reason"] == PdfParseReason.ENCRYPTED


async def test_damaged_document_is_unreadable_with_the_message_the_parser_gave() -> None:
    error, line = await refusal(reader(), pdf_bytes())

    assert "the PDF could not be read" in str(error)
    assert type(error) is UnreadableDocumentError
    assert line["reason"] == PdfParseReason.UNREADABLE
    assert line["document_id"] == str(DOCUMENT_ID)
    assert line["error"] == "UnreadableDocumentError"


@pytest.mark.parametrize(
    "build",
    [nested_arrays_pdf, lambda: compressed_nested_arrays_pdf(1), lambda: compressed_nested_arrays_pdf(4)],
    ids=["nested arrays", "16 KB object stream", "64 KB object streams"],
)
async def test_document_that_outgrows_the_watchdog_is_refused_for_memory(
    scratch: Path, build: Callable[[], bytes]
) -> None:
    error, line = await refusal(reader(), build())

    assert type(error) is UnreadableDocumentError
    assert line["reason"] == PdfParseReason.MEMORY_CEILING
    assert leftovers(scratch) == []


async def test_filter_chain_that_expands_forty_times_is_refused_for_memory() -> None:
    _, line = await refusal(reader(), ascii85_run_length_pdf())

    assert line["reason"] == PdfParseReason.MEMORY_CEILING


async def test_content_stream_at_the_operator_cap_is_still_read_under_the_ceiling() -> None:
    read = await reader().read(DOCUMENT_ID, busy_operators_pdf(pdf.MAX_CONTENT_STREAM_TOKENS - 1000))

    assert [unit.text for unit in read.kept] == [TOPIC_TEXT]


@pytest.mark.skipif(platform.system() != LINUX, reason="only Linux enforces an address-space limit")
async def test_hard_limit_alone_stops_a_single_jump_past_the_ceiling() -> None:
    unwatched = replace(INVOCATION, kill_bytes=4096 * MIB)

    _, line = await refusal(running(unwatched), ascii85_run_length_pdf())

    assert line["reason"] == PdfParseReason.MEMORY_CEILING


async def test_page_listing_one_stream_hundreds_of_times_is_decoded_once_in_the_child() -> None:
    blank = filtered_stream(zlib.compress(b" " * 15_000_000, 9), "FlateDecode", "ASCIIHexDecode")
    started = time.monotonic()

    read = await reader(deadline_seconds=15.0).read(DOCUMENT_ID, streams_pdf(blank, repeats=800))

    assert read.kept == ()
    assert time.monotonic() - started < REPEATED_STREAM_CEILING_SECONDS


async def test_child_over_its_deadline_is_killed_with_everything_it_started(
    scratch: Path, tmp_path: Path
) -> None:
    pid_file, child_file = tmp_path / "pid", tmp_path / "grandchild"
    script = (
        RECORD_PID.format(path=str(pid_file))
        + f"import subprocess; p = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)']); "
        f"open({str(child_file)!r}, 'w').write(str(p.pid)); time.sleep(60)"
    )

    started = time.monotonic()

    _, line = await refusal(scripted(script, deadline_seconds=1.0))

    assert time.monotonic() - started < KILLED_CHILD_CEILING_SECONDS
    assert line["reason"] == PdfParseReason.TIMEOUT
    assert is_gone(wait_for_pid(pid_file))
    assert is_gone(wait_for_pid(child_file))
    assert leftovers(scratch) == []


async def test_cancelled_read_kills_the_child_and_removes_the_copy(scratch: Path, tmp_path: Path) -> None:
    pid_file = tmp_path / "pid"
    script = RECORD_PID.format(path=str(pid_file)) + "time.sleep(60)"
    task = asyncio.create_task(scripted(script).read(DOCUMENT_ID, b"copy"))
    process_id = await asyncio.to_thread(wait_for_pid, pid_file)
    assert len(leftovers(scratch)) == 1

    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert is_gone(process_id)
    assert leftovers(scratch) == []


async def test_read_cancelled_while_the_copy_is_written_leaves_nothing_behind(
    scratch: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    write = pdf_process.write_private_copy
    written: list[Path] = []

    def slow_write(directory: Path, content: bytes) -> Path:
        time.sleep(0.3)
        written.append(write(directory, content))
        return written[-1]

    monkeypatch.setattr(pdf_process, "write_private_copy", slow_write)
    task = asyncio.create_task(scripted("raise SystemExit(9)").read(DOCUMENT_ID, b"copy"))
    await asyncio.sleep(0.1)

    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert len(written) == 1
    assert leftovers(scratch) == []


async def test_copy_is_private_and_randomly_named(scratch: Path, tmp_path: Path) -> None:
    seen = tmp_path / "seen"
    script = (
        "import os, sys, stat; path = sys.argv[-1]; folder = os.path.dirname(path); "
        f"open({str(seen)!r}, 'a').write(' '.join([path, str(os.stat(folder).st_mode), "
        "str(os.stat(path).st_mode), open(path).read()]) + '\\n')"
    )
    for _ in range(2):
        await refusal(scripted(script), b"copy")

    first, second = (line.split(" ") for line in seen.read_text().splitlines())
    assert first[0] != second[0]
    assert same_directory(Path(first[0]).parent.parent, scratch)
    assert stat.S_IMODE(int(first[1])) == 0o700
    assert stat.S_IMODE(int(first[2])) == 0o600
    assert first[3] == "copy"
    assert document(1).filename not in seen.read_text()


@pytest.mark.parametrize(
    ("status", "reason"),
    [
        (MEMORY_CEILING_EXIT, PdfParseReason.MEMORY_CEILING),
        (DEADLINE_EXIT, PdfParseReason.TIMEOUT),
        (1, PdfParseReason.CRASH),
    ],
)
async def test_exit_status_is_mapped_to_its_reason_without_its_stderr(
    scratch: Path, status: int, reason: PdfParseReason
) -> None:
    script = f"import sys; sys.stderr.write({LEAKED_TEXT!r}); sys.exit({status})"

    error, line = await refusal(scripted(script))

    assert LEAKED_TEXT not in str(error)
    assert line["reason"] == reason
    assert leftovers(scratch) == []


async def test_child_killed_by_a_signal_is_a_crash() -> None:
    _, line = await refusal(scripted("import os; os.kill(os.getpid(), 9)"))

    assert line["reason"] == PdfParseReason.CRASH


@pytest.mark.parametrize(
    "output",
    [
        "",
        "not json",
        "{}",
        '{"kind":"text","pages":[],"blank":0,"garbled":0,"extra":1}',
        '{"kind":"text","pages":[{"number":"1","text":"a"}],"blank":0,"garbled":0}',
        '{"kind":"text","pages":[{"number":0,"text":"a"}],"blank":0,"garbled":0}',
        '{"kind":"text","pages":[{"number":501,"text":"a"}],"blank":0,"garbled":0}',
        '{"kind":"text","pages":[{"number":1,"text":""}],"blank":0,"garbled":0}',
        '{"kind":"text","pages":[],"blank":-1,"garbled":0}',
        '{"kind":"refused","refusal":"other","detail":""}',
        '{"kind":"refused","refusal":"unreadable","detail":"' + "x" * 201 + '"}',
    ],
)
async def test_answer_in_an_unexpected_shape_is_refused(output: str) -> None:
    _, line = await refusal(scripted(f"import sys; sys.stdout.write({output!r})"))

    assert line["reason"] == PdfParseReason.INVALID_OUTPUT


async def test_answer_past_the_output_cap_is_stopped_while_it_is_written(scratch: Path) -> None:
    started = time.monotonic()

    _, line = await refusal(scripted("import sys\nwhile True: sys.stdout.write('x' * 65536)"))

    assert line["reason"] == PdfParseReason.INVALID_OUTPUT
    assert time.monotonic() - started < DEADLINE_SECONDS / 2
    assert leftovers(scratch) == []


async def test_answer_at_the_output_cap_is_read_whole_and_one_byte_more_is_not() -> None:
    cap = INVOCATION.max_output_bytes
    shell = '{"kind":"text","pages":[],"blank":0,"garbled":0}'

    read = await scripted(f"import sys; sys.stdout.write({shell!r}.ljust({cap}))").read(DOCUMENT_ID, b"")
    error, _ = await refusal(scripted(f"import sys; sys.stdout.write({shell!r}.ljust({cap + 1}))"))

    assert read == UnitsRead(kept=(), blank=0, garbled=0)
    assert "output cap" in str(error)


def test_child_environment_has_no_path_a_private_home_and_one_malloc_arena(tmp_path: Path) -> None:
    environment = PdfExtractorInvocation.environment(tmp_path)

    assert environment["PATH"] == ""
    assert environment["HOME"] == environment["TMPDIR"] == str(tmp_path)
    assert environment["MALLOC_ARENA_MAX"] == "1"


async def test_only_as_many_children_run_at_once_as_the_gate_has_slots(tmp_path: Path) -> None:
    script = (
        "import os, sys, time, pathlib; folder = pathlib.Path({folder!r}); "
        "mine = folder / f'run-{{os.getpid()}}'; mine.touch(); time.sleep(0.2); "
        "(folder / f'saw-{{os.getpid()}}').write_text(str(len(list(folder.glob('run-*'))))); mine.unlink(); "
        "sys.stdout.write({answer!r})"
    ).format(folder=str(tmp_path), answer='{"kind":"text","pages":[],"blank":0,"garbled":0}')
    reading = scripted(script, slots=2)

    await asyncio.gather(*(reading.read(DOCUMENT_ID, b"") for _ in range(6)))

    seen = await asyncio.to_thread(lambda: [int(path.read_text()) for path in tmp_path.glob("saw-*")])
    assert len(seen) == 6
    assert max(seen) == 2
    assert not reading.gate.gate.locked()


async def test_waiting_for_a_slot_does_not_spend_the_parse_deadline() -> None:
    answer = '{"kind":"text","pages":[],"blank":0,"garbled":0}'
    script = f"import sys, time; time.sleep(0.6); sys.stdout.write({answer!r})"
    reading = scripted(script, deadline_seconds=1.5, slots=1)

    await asyncio.gather(*(reading.read(DOCUMENT_ID, b"") for _ in range(4)))

    assert parses(reading) == {PdfParseReason.OK: 4}


async def test_refused_and_cancelled_reads_give_their_slot_back(tmp_path: Path) -> None:
    pid_file = tmp_path / "pid"
    reading = scripted(RECORD_PID.format(path=str(pid_file)) + "time.sleep(60)", slots=1)
    task = asyncio.create_task(reading.read(DOCUMENT_ID, b""))
    await asyncio.to_thread(wait_for_pid, pid_file)
    assert reading.gate.gate.locked()

    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert not reading.gate.gate.locked()

    crashing = scripted("raise SystemExit(1)", slots=1)
    await refusal(crashing)
    assert not crashing.gate.gate.locked()
