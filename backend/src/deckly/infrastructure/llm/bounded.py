import asyncio
from collections.abc import Callable
from dataclasses import dataclass

from deckly.infrastructure.gate import MeteredGate
from deckly.infrastructure.llm.client import LlmClient, LlmPrompt, LlmReply
from deckly.infrastructure.observability.metrics import Metrics


@dataclass(frozen=True, slots=True)
class BoundedLlmClient:
    inner: LlmClient
    gate: asyncio.Semaphore
    gate_name: str
    metrics: Metrics
    clock: Callable[[], float]

    async def complete(self, prompt: LlmPrompt) -> LlmReply:
        async with self._metered.slot():
            return await self.inner.complete(prompt)

    async def aclose(self) -> None:
        await self.inner.aclose()

    @property
    def _metered(self) -> MeteredGate:
        return MeteredGate(gate=self.gate, name=self.gate_name, metrics=self.metrics, clock=self.clock)
