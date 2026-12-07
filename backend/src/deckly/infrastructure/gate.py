import asyncio
from collections.abc import AsyncGenerator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass

from deckly.infrastructure.observability.metrics import GateWait, Metrics


@dataclass(frozen=True, slots=True)
class MeteredGate:
    gate: asyncio.Semaphore
    name: str
    metrics: Metrics
    clock: Callable[[], float]

    @asynccontextmanager
    async def slot(self) -> AsyncGenerator[None]:
        await self._acquire()
        try:
            in_flight = self.metrics.gate_in_flight.labels(gate=self.name)
            in_flight.inc()
            try:
                yield
            finally:
                in_flight.dec()
        finally:
            self.gate.release()

    async def _acquire(self) -> None:
        queued_at = self.clock()
        try:
            await self.gate.acquire()
        except asyncio.CancelledError:
            self._observe_wait(GateWait.ABANDONED, queued_at)
            raise
        self._observe_wait(GateWait.ACQUIRED, queued_at)

    def _observe_wait(self, outcome: GateWait, queued_at: float) -> None:
        self.metrics.gate_wait.labels(gate=self.name, outcome=outcome).observe(self.clock() - queued_at)
