import logging
from collections.abc import Sequence
from dataclasses import dataclass
from uuid import UUID

from deckly.domain.chat import ChatDeck, ChatTurnRequest, RevisedNote
from deckly.infrastructure.chat.faults import chat_faults_as_upstream
from deckly.infrastructure.chat.prompt import (
    build_notes_screening_prompt,
    build_request_screening_prompt,
    build_text_screening_prompt,
)
from deckly.infrastructure.llm.client import LlmClient, LlmPrompt
from deckly.infrastructure.moderation.moderator import Verdict, content_verdicts, topic_verdict
from deckly.infrastructure.moderation.prompt import note_number
from deckly.infrastructure.resilience import ProviderOperation

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class LlmChatModerator:
    request_llm: LlmClient
    reply_llm: LlmClient

    async def allows_request(self, request: ChatTurnRequest) -> bool:
        with chat_faults_as_upstream(ProviderOperation.CHAT_REQUEST_MODERATION):
            return await allowed(self.request_llm, build_request_screening_prompt(request), "chat_request")

    async def allows_text(self, text: str) -> bool:
        with chat_faults_as_upstream(ProviderOperation.CHAT_REPLY_MODERATION):
            return await allowed(self.reply_llm, build_text_screening_prompt(text), "chat_text")

    async def allowed_notes(self, deck: ChatDeck, notes: Sequence[RevisedNote]) -> frozenset[UUID]:
        with chat_faults_as_upstream(ProviderOperation.CHAT_REPLY_MODERATION):
            reply = await self.reply_llm.complete(build_notes_screening_prompt(deck, notes))
            verdicts = content_verdicts(reply).notes
        kept = frozenset(
            note.note_id
            for index, note in enumerate(notes)
            if verdicts.get(note_number(index)) is Verdict.ALLOW
        )
        logger.info(
            "chat_notes_screened",
            extra={"reply_stop": reply.stop, "screened_notes": len(notes), "kept_notes": len(kept)},
        )
        return kept


async def allowed(llm: LlmClient, prompt: LlmPrompt, subject: str) -> bool:
    reply = await llm.complete(prompt)
    verdict = topic_verdict(reply)
    logger.info("chat_screened", extra={"subject": subject, "verdict": verdict, "reply_stop": reply.stop})
    return verdict is Verdict.ALLOW
