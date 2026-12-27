from dataclasses import dataclass
from datetime import datetime

from redis.asyncio import Redis

from deckly.application.exceptions import RateLimitedError
from deckly.application.ports import Requester
from deckly.infrastructure.observability.metrics import Metrics, RateLimit
from deckly.infrastructure.quota import address_bucket
from deckly.infrastructure.rate_limit import (
    ADMITTED,
    RESERVE_SCRIPT,
    bounded_redis,
    parse_reservation,
    record_rejection,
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
        self._window = window
        self._metrics = metrics
        self._reserve = redis.register_script(RESERVE_SCRIPT)

    async def acquire(self, requester: Requester, now: datetime) -> None:
        window = self._window
        client_key = window_key(CHAT_CLIENT_KEY_PREFIX, requester.client_id, now, window.window_seconds)
        address_key = window_key(
            CHAT_ADDRESS_KEY_PREFIX, address_bucket(requester.address), now, window.window_seconds
        )
        async with bounded_redis("chat_turn_limit_unavailable", window.command_timeout_seconds):
            answer = await self._reserve(
                keys=[client_key, address_key],
                args=[window.turns_per_client, window.turns_per_address, window.window_seconds],
            )
        outcome, _ = parse_reservation(answer)
        if outcome != ADMITTED:
            limits = (RateLimit.CHAT_TURN_CLIENT, RateLimit.CHAT_TURN_ADDRESS)
            record_rejection(self._metrics, limits[outcome - 1])
            raise RateLimitedError(seconds_until_window_end(now, window.window_seconds))
