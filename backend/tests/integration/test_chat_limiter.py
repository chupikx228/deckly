import asyncio
import time
from collections.abc import AsyncIterator
from dataclasses import replace
from datetime import timedelta
from http import HTTPStatus
from uuid import UUID, uuid4

import pytest
from arq.connections import ArqRedis
from fastapi import FastAPI
from fastapi.testclient import TestClient

from deckly.application.chat import TakeChatTurn
from deckly.application.exceptions import RateLimitedError, UpstreamUnavailableError
from deckly.application.ports import Requester
from deckly.config import (
    DEFAULT_CHAT_TURN_WINDOW_SECONDS,
    DEFAULT_CHAT_TURNS_PER_ADDRESS_PER_WINDOW,
    DEFAULT_CHAT_TURNS_PER_WINDOW,
    Settings,
)
from deckly.infrastructure.chat.limiter import (
    CHAT_ADDRESS_KEY_PREFIX,
    CHAT_CLIENT_KEY_PREFIX,
    ChatWindow,
    RedisChatLimiter,
)
from deckly.infrastructure.clock import utc_now
from deckly.infrastructure.observability.metrics import Metrics, RateLimit
from deckly.infrastructure.quota import address_bucket
from deckly.infrastructure.rate_limit import window_key
from deckly.main import API_PREFIX, create_app
from tests.domain.builders import T0
from tests.fakes import fresh_metrics
from tests.integration.conftest import open_queue_pool
from tests.transport.openapi import spec_errors

pytestmark = [pytest.mark.integration, pytest.mark.anyio]

SHIPPED = ChatWindow(
    turns_per_client=DEFAULT_CHAT_TURNS_PER_WINDOW,
    turns_per_address=DEFAULT_CHAT_TURNS_PER_ADDRESS_PER_WINDOW,
    window_seconds=DEFAULT_CHAT_TURN_WINDOW_SECONDS,
    command_timeout_seconds=1.0,
)
WINDOW_START = T0.replace(minute=0, second=0)
TEST_CLIENT_HOST = "testclient"
UNREACHABLE_PORT = 1
SILENT_TIMEOUT_SECONDS = 0.3


class Tracked:
    def __init__(self, pool: ArqRedis) -> None:
        self.pool = pool
        self.requesters: list[Requester] = []

    def requester(self, address: str | None = None) -> Requester:
        chosen = Requester(client_id=uuid4(), address=address or f"2001:db8:{len(self.requesters):x}00::1")
        self.requesters.append(chosen)
        return chosen

    async def purge(self) -> None:
        for requester in self.requesters:
            for prefix, subject in (
                (CHAT_CLIENT_KEY_PREFIX, requester.client_id),
                (CHAT_ADDRESS_KEY_PREFIX, address_bucket(requester.address)),
            ):
                async for key in self.pool.scan_iter(match=f"{prefix}:{subject}:*"):
                    await self.pool.delete(key)


@pytest.fixture
async def tracked(settings: Settings) -> AsyncIterator[Tracked]:
    pool = await open_queue_pool(settings)
    tracker = Tracked(pool)
    try:
        yield tracker
    finally:
        await tracker.purge()
        await pool.aclose()


def rejections(metrics: Metrics, limit: RateLimit) -> float | None:
    return metrics.registry.get_sample_value("deckly_rate_limit_rejections_total", {"limit": limit})


async def test_a_client_gets_sixty_turns_an_hour_and_not_one_more(tracked: Tracked) -> None:
    metrics = fresh_metrics()
    limiter = RedisChatLimiter(tracked.pool, SHIPPED, metrics)
    requester, neighbour = tracked.requester(), tracked.requester()
    moment = WINDOW_START + timedelta(seconds=10)
    for _ in range(60):
        await limiter.acquire(requester, moment)

    with pytest.raises(RateLimitedError) as raised:
        await limiter.acquire(requester, moment)

    assert raised.value.retry_after_seconds == 3_590
    assert rejections(metrics, RateLimit.CHAT_TURN_CLIENT) == 1
    assert rejections(metrics, RateLimit.CHAT_TURN_ADDRESS) is None
    await limiter.acquire(neighbour, moment)
    await limiter.acquire(requester, WINDOW_START + timedelta(hours=1))


async def test_an_address_gets_two_hundred_and_forty_turns_however_many_clients(tracked: Tracked) -> None:
    metrics = fresh_metrics()
    limiter = RedisChatLimiter(tracked.pool, SHIPPED, metrics)
    address = "2001:db8:abcd:12::1"
    for _ in range(240):
        await limiter.acquire(tracked.requester(address), WINDOW_START)

    with pytest.raises(RateLimitedError):
        await limiter.acquire(tracked.requester("2001:db8:abcd:ff::2"), WINDOW_START)

    assert rejections(metrics, RateLimit.CHAT_TURN_ADDRESS) == 1
    assert rejections(metrics, RateLimit.CHAT_TURN_CLIENT) is None


async def test_concurrent_turns_never_exceed_the_limit(tracked: Tracked) -> None:
    limiter = RedisChatLimiter(tracked.pool, replace(SHIPPED, turns_per_client=5), fresh_metrics())
    requester = tracked.requester()

    outcomes = await asyncio.gather(
        *(limiter.acquire(requester, WINDOW_START) for _ in range(20)), return_exceptions=True
    )

    assert outcomes.count(None) == 5
    assert sum(isinstance(outcome, RateLimitedError) for outcome in outcomes) == 15


async def test_both_counters_expire_with_the_window(tracked: Tracked) -> None:
    requester = tracked.requester()

    await RedisChatLimiter(tracked.pool, SHIPPED, fresh_metrics()).acquire(requester, WINDOW_START)

    for prefix, subject in (
        (CHAT_CLIENT_KEY_PREFIX, requester.client_id),
        (CHAT_ADDRESS_KEY_PREFIX, address_bucket(requester.address)),
    ):
        key = window_key(prefix, subject, WINDOW_START, SHIPPED.window_seconds)
        assert 0 < await tracked.pool.ttl(key) <= SHIPPED.window_seconds


async def test_unreachable_redis_is_an_outage_not_a_free_pass() -> None:
    redis = ArqRedis(host="127.0.0.1", port=UNREACHABLE_PORT, socket_connect_timeout=0.2)
    try:
        with pytest.raises(UpstreamUnavailableError):
            await RedisChatLimiter(redis, SHIPPED, fresh_metrics()).acquire(
                Requester(client_id=uuid4(), address="203.0.113.9"), WINDOW_START
            )
    finally:
        await redis.aclose()


async def test_redis_that_never_answers_is_an_outage_within_the_step_timeout() -> None:
    released = asyncio.Event()

    async def say_nothing(_reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        await released.wait()
        writer.close()

    server = await asyncio.start_server(say_nothing, "127.0.0.1", 0)
    redis = ArqRedis(host="127.0.0.1", port=server.sockets[0].getsockname()[1])
    window = replace(SHIPPED, command_timeout_seconds=SILENT_TIMEOUT_SECONDS)
    started = time.monotonic()
    try:
        with pytest.raises(UpstreamUnavailableError):
            await RedisChatLimiter(redis, window, fresh_metrics()).acquire(
                Requester(client_id=uuid4(), address="203.0.113.9"), WINDOW_START
            )
        assert time.monotonic() - started < SILENT_TIMEOUT_SECONDS + 1
    finally:
        released.set()
        await redis.aclose()
        server.close()


@pytest.fixture
def app(settings: Settings, restored_logging: None) -> FastAPI:
    del restored_logging
    return create_app(settings)


async def fill_window(settings: Settings, client_id: UUID) -> None:
    redis = await open_queue_pool(settings)
    window_seconds = settings.limits.chat_turn_window_seconds
    now = utc_now()
    try:
        for moment in (now, now + timedelta(seconds=window_seconds)):
            key = window_key(CHAT_CLIENT_KEY_PREFIX, client_id, moment, window_seconds)
            await redis.set(key, settings.limits.chat_turns_per_window, ex=window_seconds * 2)
    finally:
        await redis.aclose()


async def purge(settings: Settings, client_id: UUID) -> None:
    redis = await open_queue_pool(settings)
    tracker = Tracked(redis)
    tracker.requesters.append(Requester(client_id=client_id, address=TEST_CLIENT_HOST))
    try:
        await tracker.purge()
    finally:
        await redis.aclose()


def test_the_app_serves_chat_and_refuses_an_exhausted_client_before_any_provider(
    settings: Settings, app: FastAPI
) -> None:
    client_id = uuid4()
    asyncio.run(fill_window(settings, client_id))
    try:
        with TestClient(app) as app_client:
            assert isinstance(app.state.take_chat_turn, TakeChatTurn)
            response = app_client.post(
                f"{API_PREFIX}/chat/turn",
                json={
                    "deck": {"title": "Capitals", "language": "en"},
                    "turns": [{"role": "user", "text": "Shorter, please"}],
                    "notes": [],
                },
                headers={"X-Client-Id": str(client_id)},
            )

        assert response.status_code == HTTPStatus.TOO_MANY_REQUESTS, response.text
        assert spec_errors("Problem", response.json()) == []
        assert response.json()["code"] == "RATE_LIMITED"
    finally:
        asyncio.run(purge(settings, client_id))
