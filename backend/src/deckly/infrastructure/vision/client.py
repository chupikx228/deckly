from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Protocol

from deckly.infrastructure.gate import MeteredGate
from deckly.infrastructure.llm.client import LlmReply
from deckly.infrastructure.resilience import CallSize, ResilientCaller


@dataclass(frozen=True, slots=True)
class VisionPrompt:
    system: str
    user: str
    image: bytes = field(repr=False)
    image_type: str
    response_schema: Mapping[str, object]


class VisionClient(Protocol):
    async def locate(self, prompt: VisionPrompt) -> LlmReply: ...

    async def aclose(self) -> None: ...


@dataclass(frozen=True, slots=True)
class ResilientVisionClient:
    inner: VisionClient
    caller: ResilientCaller

    async def locate(self, prompt: VisionPrompt) -> LlmReply:
        return await self.caller.call(lambda: self.inner.locate(prompt), size=CallSize.TYPICAL)

    async def aclose(self) -> None:
        await self.inner.aclose()


@dataclass(frozen=True, slots=True)
class BoundedVisionClient:
    inner: VisionClient
    gate: MeteredGate

    async def locate(self, prompt: VisionPrompt) -> LlmReply:
        async with self.gate.slot():
            return await self.inner.locate(prompt)

    async def aclose(self) -> None:
        await self.inner.aclose()
