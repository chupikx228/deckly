import asyncio
import itertools
import platform
import resource
import sys
from asyncio.subprocess import PIPE
from pathlib import Path

import pytest

from deckly.infrastructure.documents import pdf_guard
from deckly.infrastructure.documents.pdf_guard import (
    DEADLINE_EXIT,
    LINUX,
    MEMORY_CEILING_EXIT,
    Watchdog,
    limit_address_space,
    resident_bytes,
)
from tests.document_files import MIB

pytestmark = pytest.mark.anyio

KILL_BYTES = 100


def watchdog(resident: int, now: float) -> Watchdog:
    return Watchdog(kill_bytes=KILL_BYTES, expires_at=10.0, resident=lambda: resident, clock=lambda: now)


@pytest.mark.parametrize(
    ("resident", "now", "verdict"),
    [
        (KILL_BYTES, 10.0, None),
        (KILL_BYTES + 1, 0.0, MEMORY_CEILING_EXIT),
        (KILL_BYTES + 1, 11.0, MEMORY_CEILING_EXIT),
        (0, 10.1, DEADLINE_EXIT),
    ],
)
def test_watchdog_acts_only_past_the_ceiling_or_the_deadline(
    resident: int, now: float, verdict: int | None
) -> None:
    assert watchdog(resident, now).verdict() == verdict


def test_watchdog_that_cannot_allocate_reports_the_memory_ceiling() -> None:
    def exhausted() -> int:
        raise MemoryError

    guard = Watchdog(kill_bytes=KILL_BYTES, expires_at=10.0, resident=exhausted, clock=lambda: 0.0)

    assert guard.verdict() == MEMORY_CEILING_EXIT


def test_watchdog_keeps_polling_until_the_ceiling_is_passed_and_leaves_once(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(pdf_guard, "POLL_SECONDS", 0)
    readings = itertools.count(KILL_BYTES - 5)
    left: list[int] = []
    guard = Watchdog(
        kill_bytes=KILL_BYTES,
        expires_at=10.0,
        resident=lambda: next(readings),
        clock=lambda: 0.0,
        leave=left.append,
    )

    guard.watch()

    assert left == [MEMORY_CEILING_EXIT]
    assert next(readings) == KILL_BYTES + 2


def test_resident_memory_of_this_process_is_a_plausible_number_of_bytes() -> None:
    assert 10 * MIB < resident_bytes() < 16 * 1024 * MIB


def test_resident_memory_is_read_from_the_kernel_page_count_on_linux(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    statm = tmp_path / "statm"
    statm.write_bytes(b"900 7 3 1 0 5 0\n")
    monkeypatch.setattr(platform, "system", lambda: LINUX)
    monkeypatch.setattr(pdf_guard, "PROCESS_MEMORY", statm)

    assert resident_bytes() == 7 * resource.getpagesize()


@pytest.mark.parametrize(("system", "applied"), [(LINUX, [(5, 5)]), ("Darwin", [])])
def test_address_space_is_limited_on_linux_only(
    monkeypatch: pytest.MonkeyPatch, system: str, applied: list[tuple[int, int]]
) -> None:
    limits: list[tuple[int, int]] = []
    monkeypatch.setattr(platform, "system", lambda: system)
    monkeypatch.setattr(resource, "setrlimit", lambda _, pair: limits.append(pair))

    limit_address_space(5)

    assert limits == applied


@pytest.mark.skipif(platform.system() != LINUX, reason="the kernel enforces an address-space limit on Linux")
async def test_kernel_refuses_an_allocation_past_the_address_space_limit() -> None:
    script = (
        "from deckly.infrastructure.documents.pdf_guard import limit_address_space\n"
        f"limit_address_space({200 * MIB})\n"
        "try:\n"
        f"    bytearray({200 * MIB})\n"
        "except MemoryError:\n"
        "    print('refused')\n"
    )

    process = await asyncio.create_subprocess_exec(sys.executable, "-I", "-c", script, stdout=PIPE)
    output, _ = await process.communicate()

    assert output == b"refused\n"
