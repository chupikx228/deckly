import asyncio
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID, uuid4

import pytest
from arq.connections import ArqRedis

from deckly.application.exceptions import RateLimitedError, UpstreamUnavailableError
from deckly.application.ports import ChatLimiter, RegenerationLimiter, Requester, UploadLimiter
from deckly.infrastructure.chat.limiter import (
    CHAT_ADDRESS_KEY_PREFIX,
    CHAT_CLIENT_KEY_PREFIX,
    ChatWindow,
    RedisChatLimiter,
)
from deckly.infrastructure.observability.metrics import Metrics, RateLimit
from deckly.infrastructure.quota import (
    QUOTA_WINDOW_SECONDS,
    QuotaLimits,
    RedisGenerationQuota,
    address_bucket,
    address_key,
    client_key,
)
from deckly.infrastructure.rate_limit import window_key
from deckly.infrastructure.regeneration_limit import (
    REGENERATION_ADDRESS_KEY_PREFIX,
    REGENERATION_CLIENT_KEY_PREFIX,
    RedisRegenerationLimiter,
    RegenerationWindow,
)
from deckly.infrastructure.upload_limit import (
    ADDRESS_KEY_PREFIX,
    ARTICLE_URL_KEYS,
    CLIENT_KEY_PREFIX,
    RECORDING_URL_KEYS,
    SERVER_SUBJECT,
    FetchKeys,
    FetchWindow,
    RedisUploadLimiter,
    RedisUrlFetchLimiter,
    UploadWindow,
)
from tests.domain.builders import T0
from tests.fakes import fresh_metrics

pytestmark = [pytest.mark.integration, pytest.mark.anyio]

PER_CLIENT = 2
PER_ADDRESS = 4
PER_SERVER = 6
WINDOW_SECONDS = 60
TIMEOUT_SECONDS = 1.0
MOMENT = T0.replace(year=1998, minute=0, second=0, microsecond=0) + timedelta(seconds=10)
RETRIES = 12

type Keys = Callable[[Requester, datetime], tuple[str, ...]]


@dataclass(frozen=True, slots=True)
class Subject:
    build: Callable[[ArqRedis, Metrics], "Limiting"]
    keys: Keys
    limits: tuple[int, ...]
    labels: tuple[RateLimit, ...]
    window_seconds: int = WINDOW_SECONDS


@dataclass(frozen=True, slots=True)
class Limiting:
    limiter: ChatLimiter | RegenerationLimiter | UploadLimiter | RedisGenerationQuota

    async def __call__(self, requester: Requester) -> None:
        if isinstance(self.limiter, RedisGenerationQuota):
            await self.limiter.reserve(requester, MOMENT)
            return
        await self.limiter.acquire(requester, MOMENT)


def pair_of_keys(client_prefix: str, address_prefix: str) -> Keys:
    def keys(requester: Requester, now: datetime) -> tuple[str, ...]:
        return (
            window_key(client_prefix, requester.client_id, now, WINDOW_SECONDS),
            window_key(address_prefix, address_bucket(requester.address), now, WINDOW_SECONDS),
        )

    return keys


def quota_keys(requester: Requester, now: datetime) -> tuple[str, ...]:
    return client_key(requester.client_id, now), address_key(requester.address, now)


def fetch_subject(keys: FetchKeys) -> Subject:
    window = FetchWindow(PER_CLIENT, PER_ADDRESS, PER_SERVER, WINDOW_SECONDS, TIMEOUT_SECONDS, keys)
    two = pair_of_keys(keys.client_prefix, keys.address_prefix)

    def three(requester: Requester, now: datetime) -> tuple[str, ...]:
        server = window_key(keys.server_prefix, SERVER_SUBJECT, now, WINDOW_SECONDS)
        return *two(requester, now), server

    return Subject(
        build=lambda redis, metrics: Limiting(RedisUrlFetchLimiter(redis, window, metrics)),
        keys=three,
        limits=(PER_CLIENT, PER_ADDRESS, PER_SERVER),
        labels=(keys.client_limit, keys.address_limit, keys.server_limit),
    )


SUBJECTS = {
    "generation_quota": Subject(
        build=lambda redis, metrics: Limiting(
            RedisGenerationQuota(redis, QuotaLimits(PER_CLIENT, PER_ADDRESS, TIMEOUT_SECONDS), metrics)
        ),
        keys=quota_keys,
        limits=(PER_CLIENT, PER_ADDRESS),
        labels=(RateLimit.GENERATION_CLIENT, RateLimit.GENERATION_ADDRESS),
        window_seconds=QUOTA_WINDOW_SECONDS,
    ),
    "note_regeneration": Subject(
        build=lambda redis, metrics: Limiting(
            RedisRegenerationLimiter(
                redis, RegenerationWindow(PER_CLIENT, PER_ADDRESS, WINDOW_SECONDS, TIMEOUT_SECONDS), metrics
            )
        ),
        keys=pair_of_keys(REGENERATION_CLIENT_KEY_PREFIX, REGENERATION_ADDRESS_KEY_PREFIX),
        limits=(PER_CLIENT, PER_ADDRESS),
        labels=(RateLimit.NOTE_REGENERATION, RateLimit.NOTE_REGENERATION_ADDRESS),
    ),
    "chat_turn": Subject(
        build=lambda redis, metrics: Limiting(
            RedisChatLimiter(
                redis, ChatWindow(PER_CLIENT, PER_ADDRESS, WINDOW_SECONDS, TIMEOUT_SECONDS), metrics
            )
        ),
        keys=pair_of_keys(CHAT_CLIENT_KEY_PREFIX, CHAT_ADDRESS_KEY_PREFIX),
        limits=(PER_CLIENT, PER_ADDRESS),
        labels=(RateLimit.CHAT_TURN_CLIENT, RateLimit.CHAT_TURN_ADDRESS),
    ),
    "upload": Subject(
        build=lambda redis, metrics: Limiting(
            RedisUploadLimiter(
                redis, UploadWindow(PER_CLIENT, PER_ADDRESS, WINDOW_SECONDS, TIMEOUT_SECONDS), metrics
            )
        ),
        keys=pair_of_keys(CLIENT_KEY_PREFIX, ADDRESS_KEY_PREFIX),
        limits=(PER_CLIENT, PER_ADDRESS),
        labels=(RateLimit.DOCUMENT_UPLOAD_CLIENT, RateLimit.DOCUMENT_UPLOAD_ADDRESS),
    ),
    "recording_url": fetch_subject(RECORDING_URL_KEYS),
    "article_url": fetch_subject(ARTICLE_URL_KEYS),
}
FULL_COUNTERS = [
    pytest.param(subject, index, id=f"{name}-{index}")
    for name, subject in SUBJECTS.items()
    for index in range(len(subject.limits))
]


class Ledger:
    def __init__(self, pool: ArqRedis, subject: Subject) -> None:
        self.pool = pool
        self.subject = subject
        self.keys: set[str] = set()
        self.address = f"test-{uuid4()}"

    def requester(self, client_id: UUID | None = None, address: str | None = None) -> Requester:
        requester = Requester(client_id=client_id or uuid4(), address=address or self.address)
        self.keys.update(self.subject.keys(requester, MOMENT))
        return requester

    async def counters(self) -> dict[str, bytes | None]:
        return {key: await self.pool.get(key) for key in sorted(self.keys)}

    async def purge(self) -> None:
        for key in self.keys:
            await self.pool.delete(key)


def rejections(metrics: Metrics, label: RateLimit) -> float:
    value = metrics.registry.get_sample_value("deckly_rate_limit_rejections_total", {"limit": label})
    return 0.0 if value is None else value


@pytest.mark.parametrize(("subject", "full"), FULL_COUNTERS)
async def test_a_rejected_call_leaves_every_counter_as_it_was(
    queue_pool: ArqRedis, subject: Subject, full: int
) -> None:
    metrics = fresh_metrics()
    limiting = subject.build(queue_pool, metrics)
    ledger = Ledger(queue_pool, subject)
    caller = ledger.requester()
    await ledger.purge()
    keys = subject.keys(caller, MOMENT)
    try:
        for index, key in enumerate(keys):
            count = subject.limits[index] if index == full else subject.limits[index] - 1
            await queue_pool.set(key, count, ex=subject.window_seconds)
        before = await ledger.counters()
        waits: set[int] = set()

        for _ in range(RETRIES):
            with pytest.raises(RateLimitedError) as raised:
                await limiting(caller)
            waits.add(raised.value.retry_after_seconds)

        assert await ledger.counters() == before
        assert rejections(metrics, subject.labels[full]) == RETRIES
        assert sum(rejections(metrics, label) for label in subject.labels) == RETRIES
        elapsed = int(MOMENT.timestamp()) % subject.window_seconds
        assert waits == {subject.window_seconds - elapsed}
    finally:
        await ledger.purge()


@pytest.mark.parametrize("subject", SUBJECTS.values(), ids=SUBJECTS)
async def test_the_first_full_counter_in_order_is_the_one_reported(
    queue_pool: ArqRedis, subject: Subject
) -> None:
    metrics = fresh_metrics()
    limiting = subject.build(queue_pool, metrics)
    ledger = Ledger(queue_pool, subject)
    caller = ledger.requester()
    await ledger.purge()
    try:
        for index, key in enumerate(subject.keys(caller, MOMENT)):
            await queue_pool.set(key, subject.limits[index], ex=subject.window_seconds)

        with pytest.raises(RateLimitedError):
            await limiting(caller)

        assert rejections(metrics, subject.labels[0]) == 1
        assert sum(rejections(metrics, label) for label in subject.labels) == 1
    finally:
        await ledger.purge()


@pytest.mark.parametrize("subject", SUBJECTS.values(), ids=SUBJECTS)
async def test_a_client_retrying_past_its_limit_leaves_room_for_its_neighbours(
    queue_pool: ArqRedis, subject: Subject
) -> None:
    limiting = subject.build(queue_pool, fresh_metrics())
    ledger = Ledger(queue_pool, subject)
    stuck = ledger.requester()
    await ledger.purge()
    try:
        for _ in range(PER_CLIENT):
            await limiting(stuck)
        for _ in range(RETRIES):
            with pytest.raises(RateLimitedError):
                await limiting(stuck)

        neighbours = [ledger.requester() for _ in range(PER_ADDRESS - PER_CLIENT)]
        for neighbour in neighbours:
            await limiting(neighbour)
        with pytest.raises(RateLimitedError):
            await limiting(ledger.requester())

        assert await queue_pool.get(subject.keys(stuck, MOMENT)[1]) == str(PER_ADDRESS).encode()
        for key in subject.keys(stuck, MOMENT)[2:]:
            assert await queue_pool.get(key) == str(PER_ADDRESS).encode()
    finally:
        await ledger.purge()


@pytest.mark.parametrize(("subject", "full"), FULL_COUNTERS)
async def test_a_counter_already_past_its_limit_refuses_and_is_not_raised_further(
    queue_pool: ArqRedis, subject: Subject, full: int
) -> None:
    limiting = subject.build(queue_pool, fresh_metrics())
    ledger = Ledger(queue_pool, subject)
    caller = ledger.requester()
    await ledger.purge()
    try:
        key = subject.keys(caller, MOMENT)[full]
        await queue_pool.set(key, subject.limits[full] * 10, ex=subject.window_seconds)
        before = await ledger.counters()

        with pytest.raises(RateLimitedError):
            await limiting(caller)

        assert await ledger.counters() == before
    finally:
        await ledger.purge()


@pytest.mark.parametrize("subject", SUBJECTS.values(), ids=SUBJECTS)
async def test_concurrent_calls_spend_exactly_what_was_admitted(
    queue_pool: ArqRedis, subject: Subject
) -> None:
    limiting = subject.build(queue_pool, fresh_metrics())
    ledger = Ledger(queue_pool, subject)
    callers = [ledger.requester() for _ in range(PER_SERVER * 3)]
    await ledger.purge()
    try:
        outcomes = await asyncio.gather(*(limiting(caller) for caller in callers), return_exceptions=True)

        assert sum(outcome is None for outcome in outcomes) == PER_ADDRESS
        assert all(isinstance(outcome, RateLimitedError) for outcome in outcomes if outcome is not None)
        for key in subject.keys(callers[0], MOMENT)[1:]:
            assert await queue_pool.get(key) == str(PER_ADDRESS).encode()
    finally:
        await ledger.purge()


@pytest.mark.parametrize("subject", SUBJECTS.values(), ids=SUBJECTS)
async def test_redis_down_refuses_the_call(subject: Subject) -> None:
    unreachable = ArqRedis(host="127.0.0.1", port=1, socket_connect_timeout=0.2, socket_timeout=0.2)
    limiting = subject.build(unreachable, fresh_metrics())
    try:
        with pytest.raises(UpstreamUnavailableError):
            await limiting(Requester(client_id=uuid4(), address="198.51.100.1"))
    finally:
        await unreachable.aclose()
