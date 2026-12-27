from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime

from redis.asyncio import Redis

from deckly.application.exceptions import RateLimitedError
from deckly.application.ports import Requester
from deckly.infrastructure.observability.metrics import Metrics, RateLimit
from deckly.infrastructure.quota import (
    ADDRESS_LIMIT_REACHED,
    ADMITTED,
    CLIENT_LIMIT_REACHED,
    RESERVE_SCRIPT,
    address_bucket,
    parse_reservation,
)
from deckly.infrastructure.rate_limit import (
    bounded_redis,
    record_rejection,
    seconds_until_window_end,
    window_key,
)

REGENERATION_CLIENT_KEY_PREFIX = "deckly:regenerate-note"
REGENERATION_ADDRESS_KEY_PREFIX = "deckly:regenerate-note-address"
REJECTIONS: Mapping[int, RateLimit] = {
    CLIENT_LIMIT_REACHED: RateLimit.NOTE_REGENERATION,
    ADDRESS_LIMIT_REACHED: RateLimit.NOTE_REGENERATION_ADDRESS,
}


@dataclass(frozen=True, slots=True)
class RegenerationWindow:
    regenerations_per_client: int
    regenerations_per_address: int
    window_seconds: int
    command_timeout_seconds: float


class RedisRegenerationLimiter:
    def __init__(self, redis: Redis, window: RegenerationWindow, metrics: Metrics) -> None:
        self._window = window
        self._metrics = metrics
        self._reserve = redis.register_script(RESERVE_SCRIPT)

    async def acquire(self, requester: Requester, now: datetime) -> None:
        window = self._window
        client_key = window_key(
            REGENERATION_CLIENT_KEY_PREFIX, requester.client_id, now, window.window_seconds
        )
        address_key = window_key(
            REGENERATION_ADDRESS_KEY_PREFIX, address_bucket(requester.address), now, window.window_seconds
        )
        async with bounded_redis("regeneration_limit_unavailable", window.command_timeout_seconds):
            answer = await self._reserve(
                keys=[client_key, address_key],
                args=[
                    window.regenerations_per_client,
                    window.regenerations_per_address,
                    window.window_seconds,
                ],
            )
        outcome, _ = parse_reservation(answer)
        if outcome != ADMITTED:
            record_rejection(self._metrics, REJECTIONS.get(outcome, RateLimit.NOTE_REGENERATION))
            raise RateLimitedError(seconds_until_window_end(now, window.window_seconds))
