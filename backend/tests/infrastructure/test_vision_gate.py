import asyncio

import pytest

from deckly.application.exceptions import UpstreamUnavailableError
from deckly.domain.deck import Deck
from deckly.infrastructure.gate import MeteredGate
from deckly.infrastructure.llm.client import LlmReply, LlmUnavailableError
from deckly.infrastructure.media.thumbnail import PNG_TYPE, Thumbnail
from deckly.infrastructure.observability.metrics import VISION_GATE
from deckly.infrastructure.resilience import ResilientCaller, RetryPolicy
from deckly.infrastructure.vision.client import BoundedVisionClient, ResilientVisionClient, VisionPrompt
from deckly.infrastructure.vision.prompt import build_vision_prompt
from tests.fakes import ManualTime, fresh_metrics, fresh_probe
from tests.occlusion import INJECTED_INSTRUCTION_PNG, USABLE_REPLY, FakeVisionClient, occlusion_draft

pytestmark = pytest.mark.anyio

GATE_LIMIT = 2
BURST = 30
SAFETY_NET_SECONDS = 10
PROMPT = build_vision_prompt(
    Deck(title="Human heart"),
    occlusion_draft(),
    Thumbnail(content=INJECTED_INSTRUCTION_PNG, image_type=PNG_TYPE),
)
POLICY = RetryPolicy(
    max_attempts=2,
    attempt_timeout_seconds=90,
    deadline_seconds=120,
    base_delay_seconds=1,
    max_delay_seconds=4,
)


class CountingVision:
    def __init__(self) -> None:
        self.in_flight = 0
        self.peak = 0
        self.calls = 0

    async def locate(self, prompt: VisionPrompt) -> LlmReply:
        del prompt
        self.calls += 1
        self.in_flight += 1
        self.peak = max(self.peak, self.in_flight)
        try:
            for _ in range(3):
                await asyncio.sleep(0)
        finally:
            self.in_flight -= 1
        return USABLE_REPLY

    async def aclose(self) -> None:
        return None


async def test_burst_of_vision_calls_never_exceeds_the_gate_and_every_call_is_answered() -> None:
    provider = CountingVision()
    metrics = fresh_metrics()
    gate = MeteredGate(
        gate=asyncio.Semaphore(GATE_LIMIT), name=VISION_GATE, metrics=metrics, clock=ManualTime().clock
    )
    client = BoundedVisionClient(inner=provider, gate=gate)

    async with asyncio.timeout(SAFETY_NET_SECONDS):
        replies = await asyncio.gather(*(client.locate(PROMPT) for _ in range(BURST)))

    assert provider.peak == GATE_LIMIT
    assert provider.calls == BURST
    assert all(reply == USABLE_REPLY for reply in replies)
    assert metrics.registry.get_sample_value("deckly_gate_in_flight", {"gate": VISION_GATE}) == 0
    assert (
        metrics.registry.get_sample_value(
            "deckly_gate_wait_seconds_count", {"gate": VISION_GATE, "outcome": "acquired"}
        )
        == BURST
    )


def resilient(inner: FakeVisionClient, time: ManualTime) -> ResilientVisionClient:
    caller = ResilientCaller(POLICY, time.breaker(), time.runtime(), probe=fresh_probe())
    return ResilientVisionClient(inner=inner, caller=caller)


async def test_transient_vision_failure_is_retried_once_then_answered() -> None:
    inner = FakeVisionClient(LlmUnavailableError("503 high demand"), USABLE_REPLY)

    reply = await resilient(inner, ManualTime()).locate(PROMPT)

    assert reply == USABLE_REPLY
    assert len(inner.prompts) == 2


async def test_vision_outage_past_the_attempts_becomes_upstream_unavailable() -> None:
    inner = FakeVisionClient(LlmUnavailableError("503 high demand"))

    with pytest.raises(UpstreamUnavailableError):
        await resilient(inner, ManualTime()).locate(PROMPT)

    assert len(inner.prompts) == POLICY.max_attempts


async def test_closing_passes_through_both_wrappers() -> None:
    inner = FakeVisionClient()
    gate = MeteredGate(
        gate=asyncio.Semaphore(1), name=VISION_GATE, metrics=fresh_metrics(), clock=ManualTime().clock
    )

    await BoundedVisionClient(inner=resilient(inner, ManualTime()), gate=gate).aclose()

    assert inner.closed
