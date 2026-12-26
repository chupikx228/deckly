import json
from dataclasses import dataclass, field
from uuid import UUID

import pytest

from deckly.application.ports import RetrievedPage
from deckly.domain.source import SourceQuery
from deckly.infrastructure.llm.client import (
    LlmRejectedError,
    LlmReply,
    LlmStop,
    LlmUnavailableError,
)
from deckly.infrastructure.search.planner import (
    MAX_QUERY_CHARACTERS,
    LlmQueryPlanner,
    PlannedQueryRetriever,
)
from deckly.infrastructure.search.prompt import QUERY_SYSTEM_PROMPT, build_query_prompt
from tests.domain.builders import JOB_ID
from tests.fakes import FakeLlmClient, source_query
from tests.logs import captured_json_logs

pytestmark = pytest.mark.anyio

PLANNER_LOGGER = "deckly.infrastructure.search.planner"
NO_PAGES: tuple[RetrievedPage, ...] = ()
REQUEST = "сеньйорские вопросы для реакт девелопера"
PLANNED = "React хуки reconciliation производительность"


def reply(text: str, stop: LlmStop = LlmStop.COMPLETE) -> LlmReply:
    return LlmReply(text=text, stop=stop)


def answered(query: str) -> LlmReply:
    return reply(json.dumps({"query": query}, ensure_ascii=False))


@dataclass
class FakeSourceRetriever:
    queries: list[SourceQuery] = field(default_factory=list)

    async def retrieve(self, _job_id: UUID, query: SourceQuery) -> tuple[RetrievedPage, ...]:
        self.queries.append(query)
        return NO_PAGES


async def test_replaces_the_request_with_the_query_the_model_writes() -> None:
    planner = LlmQueryPlanner(llm=FakeLlmClient(answered(PLANNED)))

    assert await planner.plan(source_query(REQUEST)) == PLANNED


async def test_reads_the_object_out_of_a_reply_that_carries_prose_around_it() -> None:
    planner = LlmQueryPlanner(
        llm=FakeLlmClient(reply(f'Here you go: {{"query": "{PLANNED}"}} Hope that helps.'))
    )

    assert await planner.plan(source_query(REQUEST)) == PLANNED


async def test_searches_the_request_itself_when_the_model_refuses() -> None:
    planner = LlmQueryPlanner(llm=FakeLlmClient(reply("", LlmStop.REFUSED)))

    assert await planner.plan(source_query(REQUEST)) == REQUEST


async def test_searches_the_request_itself_when_the_reply_is_not_json() -> None:
    planner = LlmQueryPlanner(llm=FakeLlmClient(reply("React hooks and reconciliation")))

    assert await planner.plan(source_query(REQUEST)) == REQUEST


async def test_searches_the_request_itself_when_the_reply_is_cut_off_mid_object() -> None:
    planner = LlmQueryPlanner(llm=FakeLlmClient(reply('{"query": "React хуки', LlmStop.TRUNCATED)))

    assert await planner.plan(source_query(REQUEST)) == REQUEST


@pytest.mark.parametrize(
    "document",
    [{}, {"query": None}, {"query": 7}, {"query": ["React"]}, {"query": {"text": "React"}}, {"query": "   "}],
)
async def test_searches_the_request_itself_when_the_object_carries_no_usable_query(
    document: dict[str, object],
) -> None:
    planner = LlmQueryPlanner(llm=FakeLlmClient(reply(json.dumps(document))))

    assert await planner.plan(source_query(REQUEST)) == REQUEST


async def test_searches_the_request_itself_when_the_query_is_only_unstorable_characters() -> None:
    planner = LlmQueryPlanner(llm=FakeLlmClient(answered("\u200b\u200b")))

    assert await planner.plan(source_query(REQUEST)) == REQUEST


@pytest.mark.parametrize("error", [LlmUnavailableError("down"), LlmRejectedError("refused")])
async def test_searches_the_request_itself_when_the_model_call_fails(error: Exception) -> None:
    planner = LlmQueryPlanner(llm=FakeLlmClient(error))

    assert await planner.plan(source_query(REQUEST)) == REQUEST


async def test_caps_a_query_the_model_pads_out() -> None:
    planner = LlmQueryPlanner(llm=FakeLlmClient(answered("React " * 200)))

    planned = await planner.plan(source_query(REQUEST))

    assert len(planned) <= MAX_QUERY_CHARACTERS
    assert planned == planned.strip()


async def test_collapses_the_whitespace_and_control_characters_a_query_carries() -> None:
    planner = LlmQueryPlanner(llm=FakeLlmClient(answered("React\thooks\n\n reconciliation")))

    assert await planner.plan(source_query(REQUEST)) == "React hooks reconciliation"


async def test_shows_the_model_the_request_and_its_language_as_data() -> None:
    llm = FakeLlmClient(answered(PLANNED))

    await LlmQueryPlanner(llm=llm).plan(source_query(REQUEST))

    prompt = llm.prompts[0]
    assert prompt.system == QUERY_SYSTEM_PROMPT
    assert json.loads(prompt.user) == {"request": REQUEST, "language": source_query(REQUEST).language}


async def test_keeps_the_request_out_of_the_logs() -> None:
    with captured_json_logs() as logs:
        await LlmQueryPlanner(llm=FakeLlmClient(answered(PLANNED))).plan(source_query(REQUEST))

    [record] = logs.named("search_query_planned")
    assert record["query_characters"] == len(PLANNED)
    assert REQUEST not in json.dumps(record, ensure_ascii=False)
    assert PLANNED not in json.dumps(record, ensure_ascii=False)


async def test_records_why_a_plan_was_not_used() -> None:
    with captured_json_logs() as logs:
        await LlmQueryPlanner(llm=FakeLlmClient(LlmUnavailableError("down"))).plan(source_query(REQUEST))

    [record] = logs.named("search_query_not_planned")
    assert record["error"] == "LlmUnavailableError"


async def test_searches_the_planned_query_and_keeps_the_language() -> None:
    inner = FakeSourceRetriever()
    retriever = PlannedQueryRetriever(
        inner=inner, planner=LlmQueryPlanner(llm=FakeLlmClient(answered(PLANNED)))
    )
    query = source_query(REQUEST)

    await retriever.retrieve(JOB_ID, query)

    assert inner.queries == [SourceQuery(topic=PLANNED, language=query.language)]


async def test_still_searches_when_the_model_gives_nothing_usable() -> None:
    inner = FakeSourceRetriever()
    retriever = PlannedQueryRetriever(
        inner=inner, planner=LlmQueryPlanner(llm=FakeLlmClient(reply("nonsense")))
    )
    query = source_query(REQUEST)

    await retriever.retrieve(JOB_ID, query)

    assert inner.queries == [query]


def test_the_prompt_tells_the_model_to_answer_with_one_json_object() -> None:
    prompt = build_query_prompt(source_query(REQUEST))

    assert '{"query": "..."}' in prompt.system
    assert prompt.expected_output_tokens > 0
