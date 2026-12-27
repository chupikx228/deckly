import asyncio
import logging
from collections.abc import AsyncIterator, Iterator
from datetime import timedelta
from http import HTTPStatus
from uuid import UUID, uuid4

import pytest
from arq.connections import ArqRedis
from fastapi import FastAPI
from fastapi.testclient import TestClient

from deckly.application.exceptions import RateLimitedError, UpstreamUnavailableError
from deckly.application.ports import Requester
from deckly.application.regeneration import RegenerateNote
from deckly.config import Settings
from deckly.infrastructure.clock import utc_now
from deckly.infrastructure.quota import address_bucket
from deckly.infrastructure.rate_limit import window_key
from deckly.infrastructure.regeneration_limit import (
    REGENERATION_ADDRESS_KEY_PREFIX,
    REGENERATION_CLIENT_KEY_PREFIX,
    RedisRegenerationLimiter,
    RegenerationWindow,
)
from deckly.main import API_PREFIX, create_app
from tests.domain.builders import T0
from tests.fakes import fresh_metrics
from tests.integration.conftest import open_queue_pool
from tests.transport.openapi import spec_errors

pytestmark = [pytest.mark.integration, pytest.mark.anyio]

LIMIT = 3
ADDRESS_LIMIT = 5
TEST_PEER = "testclient"
WINDOW_SECONDS = 60
COMMAND_TIMEOUT_SECONDS = 1.0
WINDOW = RegenerationWindow(
    regenerations_per_client=LIMIT,
    regenerations_per_address=ADDRESS_LIMIT,
    window_seconds=WINDOW_SECONDS,
    command_timeout_seconds=COMMAND_TIMEOUT_SECONDS,
)
WINDOW_START = T0.replace(minute=0, second=0)


@pytest.fixture
async def pool(settings: Settings) -> AsyncIterator[ArqRedis]:
    redis = await open_queue_pool(settings)
    try:
        yield redis
    finally:
        await redis.aclose()


async def purge(redis: ArqRedis, *requesters: Requester) -> None:
    patterns = [f"{REGENERATION_CLIENT_KEY_PREFIX}:{requester.client_id}:*" for requester in requesters]
    patterns += [
        f"{REGENERATION_ADDRESS_KEY_PREFIX}:{address_bucket(requester.address)}:*" for requester in requesters
    ]
    for pattern in patterns:
        async for key in redis.scan_iter(match=pattern):
            await redis.delete(key)


def peer() -> Requester:
    return Requester(client_id=uuid4(), address=f"test-{uuid4()}")


def rotated(requester: Requester) -> Requester:
    return Requester(client_id=uuid4(), address=requester.address)


def limiter_on(pool: ArqRedis) -> RedisRegenerationLimiter:
    return RedisRegenerationLimiter(pool, WINDOW, metrics=fresh_metrics())


async def used(pool: ArqRedis, prefix: str, subject: object) -> int:
    count = await pool.get(window_key(prefix, subject, WINDOW_START, WINDOW_SECONDS))
    return 0 if count is None else int(count)


async def test_client_gets_exactly_the_limit_within_one_window(pool: ArqRedis) -> None:
    limiter = limiter_on(pool)
    requester = peer()
    try:
        for _ in range(LIMIT):
            await limiter.acquire(requester, WINDOW_START + timedelta(seconds=10))

        with pytest.raises(RateLimitedError) as raised:
            await limiter.acquire(requester, WINDOW_START + timedelta(seconds=10))

        assert raised.value.retry_after_seconds == WINDOW_SECONDS - 10
    finally:
        await purge(pool, requester)


async def test_next_window_starts_a_fresh_count(pool: ArqRedis) -> None:
    limiter = limiter_on(pool)
    requester = peer()
    try:
        for _ in range(LIMIT):
            await limiter.acquire(requester, WINDOW_START + timedelta(seconds=59))

        await limiter.acquire(requester, WINDOW_START + timedelta(seconds=60))
    finally:
        await purge(pool, requester)


async def test_clients_are_counted_separately(pool: ArqRedis) -> None:
    limiter = limiter_on(pool)
    heavy, light = peer(), peer()
    try:
        for _ in range(LIMIT):
            await limiter.acquire(heavy, WINDOW_START)
        with pytest.raises(RateLimitedError):
            await limiter.acquire(heavy, WINDOW_START)

        await limiter.acquire(light, WINDOW_START)
    finally:
        await purge(pool, heavy, light)


async def test_rotating_the_client_id_stops_at_the_address_limit(pool: ArqRedis) -> None:
    limiter = limiter_on(pool)
    first = peer()
    callers = [rotated(first) for _ in range(ADDRESS_LIMIT + 1)]
    try:
        for caller in callers[:ADDRESS_LIMIT]:
            await limiter.acquire(caller, WINDOW_START + timedelta(seconds=10))

        with pytest.raises(RateLimitedError) as raised:
            await limiter.acquire(callers[-1], WINDOW_START + timedelta(seconds=10))

        assert raised.value.retry_after_seconds == WINDOW_SECONDS - 10
        assert await used(pool, REGENERATION_CLIENT_KEY_PREFIX, callers[-1].client_id) == 0
        assert await used(pool, REGENERATION_ADDRESS_KEY_PREFIX, first.address) == ADDRESS_LIMIT
    finally:
        await purge(pool, *callers)


async def test_a_client_retrying_after_its_rejection_does_not_use_up_the_shared_address(
    pool: ArqRedis,
) -> None:
    limiter = limiter_on(pool)
    greedy = peer()
    neighbour = rotated(greedy)
    try:
        for _ in range(LIMIT):
            await limiter.acquire(greedy, WINDOW_START)
        for _ in range(ADDRESS_LIMIT * 2):
            with pytest.raises(RateLimitedError):
                await limiter.acquire(greedy, WINDOW_START)

        for _ in range(ADDRESS_LIMIT - LIMIT):
            await limiter.acquire(neighbour, WINDOW_START)

        assert await used(pool, REGENERATION_CLIENT_KEY_PREFIX, greedy.client_id) == LIMIT
        assert await used(pool, REGENERATION_ADDRESS_KEY_PREFIX, greedy.address) == ADDRESS_LIMIT
    finally:
        await purge(pool, greedy, neighbour)


@pytest.mark.parametrize(
    ("neighbour", "shares_the_bucket"),
    [
        ("2001:db8:77:ab00::1", True),
        ("2001:db8:77:abff:ffff:ffff:ffff:ffff", True),
        ("2001:db8:77:ac00::1", False),
    ],
)
async def test_an_ipv6_network_of_56_bits_shares_one_address_budget(
    pool: ArqRedis, neighbour: str, *, shares_the_bucket: bool
) -> None:
    limiter = limiter_on(pool)
    home = "2001:db8:77:ab12::9"
    callers = [Requester(client_id=uuid4(), address=home) for _ in range(ADDRESS_LIMIT)]
    other = Requester(client_id=uuid4(), address=neighbour)
    await purge(pool, *callers, other)
    try:
        for caller in callers:
            await limiter.acquire(caller, WINDOW_START)

        outcome = await asyncio.gather(limiter.acquire(other, WINDOW_START), return_exceptions=True)

        assert isinstance(outcome[0], RateLimitedError) == shares_the_bucket
    finally:
        await purge(pool, *callers, other)


async def test_counters_expire_with_their_window(pool: ArqRedis) -> None:
    limiter = limiter_on(pool)
    requester = peer()
    try:
        await limiter.acquire(requester, WINDOW_START)

        for prefix, subject in (
            (REGENERATION_CLIENT_KEY_PREFIX, requester.client_id),
            (REGENERATION_ADDRESS_KEY_PREFIX, requester.address),
        ):
            ttl = await pool.ttl(window_key(prefix, subject, WINDOW_START, WINDOW_SECONDS))
            assert 0 < ttl <= WINDOW_SECONDS
    finally:
        await purge(pool, requester)


async def test_concurrent_requests_never_exceed_either_limit(pool: ArqRedis) -> None:
    limiter = limiter_on(pool)
    single = peer()
    shared = peer()
    rotating = [rotated(shared) for _ in range(ADDRESS_LIMIT * 4)]
    try:
        for callers, allowed in (([single] * (LIMIT * 4), LIMIT), (rotating, ADDRESS_LIMIT)):
            outcomes = await asyncio.gather(
                *(limiter.acquire(caller, WINDOW_START) for caller in callers), return_exceptions=True
            )

            assert sum(1 for outcome in outcomes if outcome is None) == allowed
            assert all(isinstance(outcome, RateLimitedError) for outcome in outcomes if outcome is not None)
    finally:
        await purge(pool, single, *rotating)


async def test_unreachable_redis_is_an_upstream_outage_not_a_free_pass() -> None:
    unreachable = ArqRedis(host="127.0.0.1", port=1, socket_connect_timeout=0.2, socket_timeout=0.2)
    limiter = RedisRegenerationLimiter(unreachable, WINDOW, metrics=fresh_metrics())
    try:
        with pytest.raises(UpstreamUnavailableError):
            await limiter.acquire(peer(), WINDOW_START)
    finally:
        await unreachable.aclose()


async def fill_window(settings: Settings, prefix: str, subject: object, count: int) -> None:
    redis = await open_queue_pool(settings)
    window_seconds = settings.limits.note_regeneration_window_seconds
    now = utc_now()
    try:
        for moment in (now, now + timedelta(seconds=window_seconds)):
            key = window_key(prefix, subject, moment, window_seconds)
            await redis.set(key, count, ex=window_seconds * 2)
    finally:
        await redis.aclose()


async def purge_peer(settings: Settings, client_id: UUID) -> None:
    redis = await open_queue_pool(settings)
    try:
        await purge(redis, Requester(client_id=client_id, address=TEST_PEER))
    finally:
        await redis.aclose()


@pytest.fixture
def app(settings: Settings) -> Iterator[FastAPI]:
    root = logging.getLogger()
    handlers, level = root.handlers[:], root.level
    try:
        yield create_app(settings)
    finally:
        root.handlers, root.level = handlers, level


@pytest.mark.parametrize("exhausted", ["client", "address"])
def test_app_wires_regeneration_and_refuses_an_exhausted_budget_before_any_provider(
    settings: Settings, app: FastAPI, exhausted: str
) -> None:
    client_id = uuid4()
    limits = settings.limits
    prefix, subject, count = {
        "client": (REGENERATION_CLIENT_KEY_PREFIX, client_id, limits.note_regenerations_per_window),
        "address": (
            REGENERATION_ADDRESS_KEY_PREFIX,
            TEST_PEER,
            limits.note_regenerations_per_address_per_window,
        ),
    }[exhausted]
    asyncio.run(purge_peer(settings, client_id))
    asyncio.run(fill_window(settings, prefix, subject, count))
    try:
        with TestClient(app) as app_client:
            assert isinstance(app.state.regenerate_note, RegenerateNote)
            response = app_client.post(
                f"{API_PREFIX}/notes/regenerate",
                json={
                    "topic": "Road signs",
                    "language": "ru",
                    "noteType": "basic",
                    "rejectedNote": {"fields": {"front": "a", "back": "b"}},
                    "reason": "duplicate",
                },
                headers={"X-Client-Id": str(client_id)},
            )

        assert response.status_code == HTTPStatus.TOO_MANY_REQUESTS, response.text
        body = response.json()
        assert spec_errors("Problem", body) == []
        assert body["code"] == "RATE_LIMITED"
        assert 0 < body["retryAfterSeconds"] <= limits.note_regeneration_window_seconds
        assert response.headers["Retry-After"] == str(body["retryAfterSeconds"])
    finally:
        asyncio.run(purge_peer(settings, client_id))
