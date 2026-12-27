from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from hashlib import sha256
from uuid import UUID, uuid4

import pytest
from arq.connections import ArqRedis

from deckly.infrastructure.quota import QUOTA_WINDOW_SECONDS, RELEASE_SCRIPT, address_key, client_key
from deckly.infrastructure.rate_limit import RESERVE_SCRIPT, window_key
from deckly.infrastructure.regeneration_limit import (
    REGENERATION_ADDRESS_KEY_PREFIX,
    REGENERATION_CLIENT_KEY_PREFIX,
)
from tests.domain.builders import T0

pytestmark = [pytest.mark.integration, pytest.mark.anyio]

TWO_COUNTER_SCRIPT = """
local client = tonumber(redis.call('GET', KEYS[1]) or '0')
local address = tonumber(redis.call('GET', KEYS[2]) or '0')
if client >= tonumber(ARGV[1]) then
    return {1, client}
end
if address >= tonumber(ARGV[2]) then
    return {2, client}
end
client = redis.call('INCR', KEYS[1])
redis.call('INCR', KEYS[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
redis.call('EXPIRE', KEYS[2], ARGV[3])
return {0, client}
"""
ADDRESSES = ("198.51.100.201", "2001:db8:5c1:ab00::7")
CLIENTS = 6
CALLS = 600
SEEDS = (1, 20261227, 987654321)
RELEASE_PERCENT = 15
PERCENT = 100
WINDOWS_CROSSED = 4
REGENERATION_WINDOW_SECONDS = 60


@dataclass(frozen=True, slots=True)
class Scheme:
    keys: Callable[[UUID, str, datetime], tuple[str, str]]
    client_limit: int
    address_limit: int
    window_seconds: int
    releases: bool


def quota_keys(client_id: UUID, address: str, now: datetime) -> tuple[str, str]:
    return client_key(client_id, now), address_key(address, now)


def regeneration_keys(client_id: UUID, address: str, now: datetime) -> tuple[str, str]:
    return (
        window_key(REGENERATION_CLIENT_KEY_PREFIX, client_id, now, REGENERATION_WINDOW_SECONDS),
        window_key(REGENERATION_ADDRESS_KEY_PREFIX, address, now, REGENERATION_WINDOW_SECONDS),
    )


SCHEMES = {
    "generation_quota": Scheme(quota_keys, 4, 9, QUOTA_WINDOW_SECONDS, releases=True),
    "note_regeneration": Scheme(regeneration_keys, 3, 7, REGENERATION_WINDOW_SECONDS, releases=False),
}


@pytest.fixture
async def namespaces(queue_pool: ArqRedis) -> AsyncIterator[tuple[str, str]]:
    run = uuid4().hex
    old, new = f"test-equivalence:{run}:old:", f"test-equivalence:{run}:new:"
    try:
        yield old, new
    finally:
        async for key in queue_pool.scan_iter(match=f"test-equivalence:{run}:*"):
            await queue_pool.delete(key)


async def counters(pool: ArqRedis, namespace: str, keys: list[str]) -> list[bytes | None]:
    values: list[bytes | None] = await pool.mget([namespace + key for key in keys])
    return values


def drawn(seed: int, call: int, purpose: str, below: int) -> int:
    digest = sha256(f"{seed}:{call}:{purpose}".encode()).digest()
    return int.from_bytes(digest[:8]) % below


@pytest.mark.parametrize("seed", SEEDS)
@pytest.mark.parametrize("scheme", SCHEMES.values(), ids=SCHEMES)
async def test_shared_script_behaves_exactly_like_the_two_counter_one(
    queue_pool: ArqRedis, namespaces: tuple[str, str], scheme: Scheme, seed: int
) -> None:
    old, new = namespaces
    scripts = (
        (old, queue_pool.register_script(TWO_COUNTER_SCRIPT)),
        (new, queue_pool.register_script(RESERVE_SCRIPT)),
    )
    release = queue_pool.register_script(RELEASE_SCRIPT)
    clients = [uuid4() for _ in range(CLIENTS)]
    step = timedelta(seconds=scheme.window_seconds * WINDOWS_CROSSED / CALLS)
    now = T0.replace(hour=0, minute=0, second=0, microsecond=0)
    seen: list[str] = []
    outcomes: set[int] = set()
    windows: set[str] = set()

    for call in range(CALLS):
        now += step
        client = clients[drawn(seed, call, "client", CLIENTS)]
        keys = scheme.keys(client, ADDRESSES[drawn(seed, call, "address", len(ADDRESSES))], now)
        seen += [key for key in keys if key not in seen]
        windows.add(keys[0].rsplit(":", 1)[1])
        if scheme.releases and drawn(seed, call, "release", PERCENT) < RELEASE_PERCENT:
            for namespace, _ in scripts:
                await release(keys=[namespace + key for key in keys])
        else:
            answers = [
                await script(
                    keys=[namespace + key for key in keys],
                    args=[scheme.client_limit, scheme.address_limit, scheme.window_seconds],
                )
                for namespace, script in scripts
            ]
            assert answers[0] == answers[1]
            outcomes.add(answers[0][0])

        assert await counters(queue_pool, old, seen) == await counters(queue_pool, new, seen)
        for key in keys:
            assert abs(await queue_pool.ttl(old + key) - await queue_pool.ttl(new + key)) <= 1

    assert outcomes == {0, 1, 2}
    assert len(windows) > WINDOWS_CROSSED - 1
