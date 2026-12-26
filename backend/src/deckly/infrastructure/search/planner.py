import json
import logging
from dataclasses import dataclass, replace
from typing import Protocol
from uuid import UUID

from deckly.application.ports import RetrievedPage, SourceRetriever
from deckly.domain.source import SourceQuery
from deckly.domain.text import is_blank, strip_unstorable
from deckly.infrastructure.card_generator.extraction import first_opening
from deckly.infrastructure.card_generator.untrusted import as_object
from deckly.infrastructure.llm.client import LlmClient, LlmError, LlmReply, LlmStop
from deckly.infrastructure.search.cleaning import visible_words
from deckly.infrastructure.search.prompt import build_query_prompt

logger = logging.getLogger(__name__)

MAX_QUERY_CHARACTERS = 200
NOTHING_DECODED = None

QUERY_DECODER = json.JSONDecoder(strict=False)


class QueryPlanner(Protocol):
    async def plan(self, query: SourceQuery) -> str: ...


def decoded_reply(text: str) -> object:
    start = first_opening(text)
    if start < 0:
        return NOTHING_DECODED
    try:
        value: object = QUERY_DECODER.raw_decode(text, start)[0]
    except (ValueError, RecursionError):
        return NOTHING_DECODED
    return value


def planned_query(reply: LlmReply) -> str | None:
    if reply.stop is LlmStop.REFUSED:
        return None
    document = as_object(decoded_reply(reply.text))
    if document is None:
        return None
    written = document.get("query")
    if not isinstance(written, str):
        return None
    query = visible_words(strip_unstorable(written))[:MAX_QUERY_CHARACTERS].strip()
    return None if is_blank(query) else query


@dataclass(frozen=True, slots=True)
class LlmQueryPlanner:
    llm: LlmClient

    async def plan(self, query: SourceQuery) -> str:
        try:
            reply = await self.llm.complete(build_query_prompt(query))
        except LlmError as error:
            logger.warning("search_query_not_planned", extra={"error": type(error).__name__})
            return query.topic
        planned = planned_query(reply)
        if planned is None:
            logger.warning("search_query_not_planned", extra={"reply_stop": reply.stop})
            return query.topic
        logger.info("search_query_planned", extra={"query_characters": len(planned)})
        return planned


@dataclass(frozen=True, slots=True)
class PlannedQueryRetriever:
    inner: SourceRetriever
    planner: QueryPlanner

    async def retrieve(self, job_id: UUID, query: SourceQuery) -> tuple[RetrievedPage, ...]:
        planned = await self.planner.plan(query)
        return await self.inner.retrieve(job_id, replace(query, topic=planned))
