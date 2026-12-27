import os
import platform
import resource
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from deckly.infrastructure.documents.extraction import MonotonicClock

MEMORY_CEILING_EXIT = 77
DEADLINE_EXIT = 78
POLL_SECONDS = 0.01
DEADLINE_GRACE_SECONDS = 2.0
PROCESS_MEMORY = Path("/proc/self/statm")
RESIDENT_PAGES_FIELD = 1
LINUX = "Linux"


def is_linux() -> bool:
    return platform.system() == LINUX


def resident_bytes() -> int:
    if is_linux():
        fields = PROCESS_MEMORY.read_bytes().split()
        return int(fields[RESIDENT_PAGES_FIELD]) * resource.getpagesize()
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss


def limit_address_space(limit_bytes: int) -> None:
    if is_linux():
        resource.setrlimit(resource.RLIMIT_AS, (limit_bytes, limit_bytes))


@dataclass(frozen=True, slots=True)
class Watchdog:
    kill_bytes: int
    expires_at: float
    resident: Callable[[], int] = resident_bytes
    clock: MonotonicClock = time.monotonic
    leave: Callable[[int], None] = os._exit

    def verdict(self) -> int | None:
        try:
            if self.resident() > self.kill_bytes:
                return MEMORY_CEILING_EXIT
        except MemoryError:
            return MEMORY_CEILING_EXIT
        return DEADLINE_EXIT if self.clock() > self.expires_at else None

    def watch(self) -> None:
        while (status := self.verdict()) is None:
            time.sleep(POLL_SECONDS)
        self.leave(status)

    def start(self) -> None:
        threading.Thread(target=self.watch, name="pdf-watchdog", daemon=True).start()
