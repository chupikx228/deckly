import asyncio
import logging
import math
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from redis.exceptions import RedisError

from deckly.application.exceptions import UpstreamUnavailableError
from deckly.infrastructure.observability.metrics import Metrics, RateLimit

logger = logging.getLogger(__name__)

MIN_RETRY_AFTER_SECONDS = 1
ADMITTED = 0
RESERVATION_FIELDS = 2
RESERVE_SCRIPT = """
local counts = {}
for index, key in ipairs(KEYS) do
    counts[index] = tonumber(redis.call('GET', key) or '0')
end
for index, count in ipairs(counts) do
    if count >= tonumber(ARGV[index]) then
        return {index, counts[1]}
    end
end
for index, key in ipairs(KEYS) do
    counts[index] = redis.call('INCR', key)
    redis.call('EXPIRE', key, ARGV[#KEYS + 1])
end
return {0, counts[1]}
"""


def window_index(now: datetime, window_seconds: int) -> int:
    return math.floor(now.timestamp()) // window_seconds


def window_key(prefix: str, subject: object, now: datetime, window_seconds: int) -> str:
    return f"{prefix}:{subject}:{window_index(now, window_seconds)}"


def window_end(now: datetime, window_seconds: int) -> datetime:
    return datetime.fromtimestamp((window_index(now, window_seconds) + 1) * window_seconds, UTC)


def seconds_until_window_end(now: datetime, window_seconds: int) -> int:
    elapsed = now.timestamp() % window_seconds
    return max(MIN_RETRY_AFTER_SECONDS, math.ceil(window_seconds - elapsed))


def require_count(answer: object, command: str) -> int:
    if not isinstance(answer, int):
        message = f"redis answered {command} with {type(answer).__name__}"
        raise TypeError(message)
    return answer


def parse_reservation(answer: object) -> tuple[int, int]:
    if not isinstance(answer, list) or len(answer) != RESERVATION_FIELDS:
        message = f"redis answered the counter reservation with {answer!r}"
        raise TypeError(message)
    outcome, used = answer
    return require_count(outcome, "EVALSHA"), require_count(used, "EVALSHA")


def record_rejection(metrics: Metrics, limit: RateLimit) -> None:
    metrics.rate_limit_rejections.labels(limit=limit).inc()
    logger.info("rate_limit_rejected", extra={"limit": limit})


@asynccontextmanager
async def bounded_redis(event: str, timeout_seconds: float) -> AsyncIterator[None]:
    try:
        async with asyncio.timeout(timeout_seconds):
            yield
    except (RedisError, OSError, TimeoutError) as error:
        logger.warning(event, extra={"error": type(error).__name__})
        raise UpstreamUnavailableError(MIN_RETRY_AFTER_SECONDS) from error
