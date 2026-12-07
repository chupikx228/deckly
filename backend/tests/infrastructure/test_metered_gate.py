import asyncio

import pytest

from deckly.infrastructure.gate import MeteredGate
from deckly.infrastructure.observability.metrics import GateWait, Metrics
from tests.fakes import ManualTime, fresh_metrics

pytestmark = pytest.mark.anyio

GATE = "test_gate"
SAFETY_NET_SECONDS = 10
QUEUE_WAIT_SECONDS = 3.0


class SlotFailedError(Exception):
    pass


def metered(limit: int, metrics: Metrics, time: ManualTime | None = None) -> MeteredGate:
    return MeteredGate(
        gate=asyncio.Semaphore(limit),
        name=GATE,
        metrics=metrics,
        clock=(time if time is not None else ManualTime()).clock,
    )


def sample(metrics: Metrics, name: str, labels: dict[str, str]) -> float | None:
    return metrics.registry.get_sample_value(name, labels)


async def test_slot_counts_in_flight_while_held_and_hands_the_slot_back() -> None:
    metrics = fresh_metrics()
    gate = metered(1, metrics)

    async with gate.slot():
        assert sample(metrics, "deckly_gate_in_flight", {"gate": GATE}) == 1
        assert gate.gate.locked()

    assert sample(metrics, "deckly_gate_in_flight", {"gate": GATE}) == 0
    assert not gate.gate.locked()


async def test_failure_inside_a_slot_propagates_and_releases_it() -> None:
    metrics = fresh_metrics()
    gate = metered(1, metrics)

    with pytest.raises(SlotFailedError):
        async with gate.slot():
            raise SlotFailedError

    assert not gate.gate.locked()
    assert sample(metrics, "deckly_gate_in_flight", {"gate": GATE}) == 0


async def test_waiter_records_its_wait_and_a_cancelled_waiter_is_abandoned() -> None:
    metrics = fresh_metrics()
    time = ManualTime()
    gate = metered(1, metrics, time)
    release = asyncio.Event()

    async def hold() -> None:
        async with gate.slot():
            await release.wait()

    holder = asyncio.create_task(hold())
    await asyncio.sleep(0)
    abandoned = asyncio.create_task(hold())
    waiter = asyncio.create_task(hold())
    await asyncio.sleep(0)
    time.now += QUEUE_WAIT_SECONDS
    abandoned.cancel()
    release.set()

    async with asyncio.timeout(SAFETY_NET_SECONDS):
        await asyncio.gather(holder, waiter)

    acquired = {"gate": GATE, "outcome": GateWait.ACQUIRED}
    gave_up = {"gate": GATE, "outcome": GateWait.ABANDONED}
    assert sample(metrics, "deckly_gate_wait_seconds_count", acquired) == 2
    assert sample(metrics, "deckly_gate_wait_seconds_sum", acquired) == QUEUE_WAIT_SECONDS
    assert sample(metrics, "deckly_gate_wait_seconds_count", gave_up) == 1
    assert not gate.gate.locked()
