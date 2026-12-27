from dataclasses import dataclass
from datetime import datetime

from redis.asyncio import Redis

from deckly.application.exceptions import RateLimitedError
from deckly.application.ports import Requester
from deckly.infrastructure.observability.metrics import Metrics, RateLimit
from deckly.infrastructure.quota import address_bucket
from deckly.infrastructure.rate_limit import (
    bounded_redis,
    record_rejection,
    require_count,
    seconds_until_window_end,
    window_key,
)

CHAT_CLIENT_KEY_PREFIX = "deckly:chat-turn:client"
CHAT_ADDRESS_KEY_PREFIX = "deckly:chat-turn:address"


@dataclass(frozen=True, slots=True)
class ChatWindow:
    turns_per_client: int
    turns_per_address: int
    window_seconds: int
    command_timeout_seconds: float


class RedisChatLimiter:
    def __init__(self, redis: Redis, window: ChatWindow, metrics: Metrics) -> None:
        self._redis = redis
        self._window = window
        self._metrics = metrics

    async def acquire(self, requester: Requester, now: datetime) -> None:
        window = self._window
        client_key = window_key(CHAT_CLIENT_KEY_PREFIX, requester.client_id, now, window.window_seconds)
        address_key = window_key(
            CHAT_ADDRESS_KEY_PREFIX, address_bucket(requester.address), now, window.window_seconds
        )
        async with (
            bounded_redis("chat_turn_limit_unavailable", window.command_timeout_seconds),
            self._redis.pipeline(transaction=True) as pipeline,
        ):
            pipeline.incr(client_key)
            pipeline.expire(client_key, window.window_seconds)
            pipeline.incr(address_key)
            pipeline.expire(address_key, window.window_seconds)
            client_count, _, address_count, _ = await pipeline.execute()
        for count, allowed, limit in (
            (client_count, window.turns_per_client, RateLimit.CHAT_TURN_CLIENT),
            (address_count, window.turns_per_address, RateLimit.CHAT_TURN_ADDRESS),
        ):
            if require_count(count, "INCR") > allowed:
                record_rejection(self._metrics, limit)
                raise RateLimitedError(seconds_until_window_end(now, window.window_seconds))
