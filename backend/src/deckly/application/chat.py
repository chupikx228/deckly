import asyncio
import logging
from collections import Counter
from dataclasses import dataclass

from deckly.application.correlation import REQUEST_ID, correlated
from deckly.application.exceptions import NoValidContentError, UpstreamUnavailableError
from deckly.application.generations import Clock
from deckly.application.ports import ChatLimiter, ChatModerator, ChatReviser, Requester
from deckly.application.regeneration import TIMED_OUT_RETRY_AFTER_SECONDS, RequestIdFactory
from deckly.domain.chat import (
    ChatLimits,
    ChatReply,
    ChatReplyKind,
    ChatRevision,
    ChatText,
    ChatTurnRequest,
)
from deckly.domain.exceptions import TopicRejectedError

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class TakeChatTurn:
    limits: ChatLimits
    limiter: ChatLimiter
    moderator: ChatModerator
    reviser: ChatReviser
    clock: Clock
    new_request_id: RequestIdFactory
    timeout_seconds: float

    async def __call__(self, request: ChatTurnRequest, requester: Requester) -> ChatReply:
        self.limits.require(request)
        request_id = self.new_request_id()
        with correlated(REQUEST_ID, request_id):
            try:
                async with asyncio.timeout(self.timeout_seconds):
                    reply = await self._answer(request, requester)
            except TimeoutError as error:
                logger.warning("chat_turn_timed_out", extra={"timeout_seconds": self.timeout_seconds})
                raise UpstreamUnavailableError(TIMED_OUT_RETRY_AFTER_SECONDS) from error
            log_finished(request, reply)
            return reply

    async def _answer(self, request: ChatTurnRequest, requester: Requester) -> ChatReply:
        await self.limiter.acquire(requester, self.clock())
        if not await self.moderator.allows_request(request):
            logger.info("chat_turn_rejected")
            message = "the conversation, the deck title or a note violates the content policy"
            raise TopicRejectedError(message)
        reply = await self.reviser.reply(request)
        if isinstance(reply, ChatText):
            return await self._screened_text(reply)
        return await self._screened_revision(request, reply)

    async def _screened_text(self, reply: ChatText) -> ChatText:
        if not await self.moderator.allows_text(reply.text):
            logger.warning("chat_reply_blocked", extra={"kind": reply.kind})
            message = "the reply violates the content policy"
            raise NoValidContentError(message)
        return reply

    async def _screened_revision(self, request: ChatTurnRequest, revision: ChatRevision) -> ChatRevision:
        if not revision.notes:
            return revision
        allowed = await self.moderator.allowed_notes(request.deck, revision.notes)
        return revision.without_blocked(allowed)


def skipped_by_reason(revision: ChatRevision) -> dict[str, int]:
    return dict(Counter(str(reason) for reason in revision.skipped.values()))


def log_finished(request: ChatTurnRequest, reply: ChatReply) -> None:
    revision = reply if isinstance(reply, ChatRevision) else ChatRevision()
    logger.info(
        "chat_turn_finished",
        extra={
            "kind": reply.kind if isinstance(reply, ChatText) else ChatReplyKind.REVISE,
            "turns": len(request.turns),
            "sent_notes": len(request.notes),
            "editable_notes": len(request.editable_ids),
            "revised_notes": len(revision.notes),
            "skipped_notes": skipped_by_reason(revision),
        },
    )
