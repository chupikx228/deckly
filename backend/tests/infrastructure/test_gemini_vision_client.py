import base64
import json
from collections.abc import Callable

import httpx2
import pytest

from deckly.domain.deck import Deck
from deckly.infrastructure.llm.client import (
    REDACTED,
    LlmEndpoint,
    LlmRejectedError,
    LlmReply,
    LlmStop,
    LlmUnavailableError,
)
from deckly.infrastructure.media.thumbnail import PNG_TYPE, Thumbnail
from deckly.infrastructure.vision.gemini_client import GeminiVisionClient
from deckly.infrastructure.vision.prompt import build_vision_prompt
from tests.occlusion import INJECTED_INSTRUCTION_PNG, occlusion_draft

pytestmark = pytest.mark.anyio

API_KEY = "test-gemini-vision-key-0123456789-abcdefgh"
ENDPOINT = LlmEndpoint(
    base_url="https://generativelanguage.test/v1beta",
    api_key=API_KEY,
    model="gemini-vision-test",
    max_output_tokens=2048,
    timeout_seconds=5,
)
PROMPT = build_vision_prompt(
    Deck(title="Human heart"),
    occlusion_draft(),
    Thumbnail(content=INJECTED_INSTRUCTION_PNG, image_type=PNG_TYPE),
)
REPLY_TEXT = json.dumps({"verdict": "usable", "labels": []})
RETRY_INFO = "type.googleapis.com/google.rpc.RetryInfo"

type Handler = Callable[[httpx2.Request], httpx2.Response]


class Recorder:
    def __init__(self, respond: Handler) -> None:
        self.respond = respond
        self.requests: list[httpx2.Request] = []

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        return self.respond(request)


def answering(body: object, status: int = 200) -> Handler:
    return lambda _: httpx2.Response(status, json=body)


def generated(text: str = REPLY_TEXT, finish_reason: str = "STOP") -> dict[str, object]:
    return {"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": finish_reason}]}


async def locate_with(handler: Handler) -> LlmReply:
    client = GeminiVisionClient(ENDPOINT, httpx2.MockTransport(handler))
    try:
        return await client.locate(PROMPT)
    finally:
        await client.aclose()


async def test_request_sends_the_image_inline_with_a_json_schema_and_the_key_in_a_header() -> None:
    recorder = Recorder(answering(generated()))

    reply = await locate_with(recorder)

    (request,) = recorder.requests
    body = json.loads(request.content)
    image, text = body["contents"][0]["parts"]
    assert reply == LlmReply(text=REPLY_TEXT, stop=LlmStop.COMPLETE)
    assert request.url.path == "/v1beta/models/gemini-vision-test:generateContent"
    assert request.headers["x-goog-api-key"] == API_KEY
    assert API_KEY not in str(request.url)
    assert image == {
        "inlineData": {"mimeType": PNG_TYPE, "data": base64.b64encode(INJECTED_INSTRUCTION_PNG).decode()}
    }
    assert list(json.loads(text["text"])["terms"].values()) == list(occlusion_draft().terms)
    assert body["systemInstruction"]["parts"][0]["text"] == PROMPT.system
    config = body["generationConfig"]
    assert config["responseMimeType"] == "application/json"
    assert config["responseJsonSchema"] == PROMPT.response_schema
    assert config["maxOutputTokens"] == ENDPOINT.max_output_tokens


async def test_rate_limit_is_transient_and_carries_the_retry_delay() -> None:
    error = {"error": {"code": 429, "details": [{"@type": RETRY_INFO, "retryDelay": "17s"}]}}

    with pytest.raises(LlmUnavailableError) as raised:
        await locate_with(answering(error, status=429))

    assert raised.value.retry_after_seconds == 17


async def test_overloaded_model_is_transient() -> None:
    with pytest.raises(LlmUnavailableError):
        await locate_with(answering({"error": {"code": 503, "message": "high demand"}}, status=503))


async def test_bad_request_is_rejected_and_never_echoes_the_key() -> None:
    with pytest.raises(LlmRejectedError) as raised:
        await locate_with(answering({"error": {"message": f"bad key {API_KEY}"}}, status=400))

    assert API_KEY not in str(raised.value)
    assert REDACTED in str(raised.value)


async def test_safety_block_is_a_refusal() -> None:
    reply = await locate_with(answering(generated(text="", finish_reason="IMAGE_SAFETY")))

    assert reply.stop is LlmStop.REFUSED


async def test_transport_failure_is_transient() -> None:
    def fail(request: httpx2.Request) -> httpx2.Response:
        message = "timed out"
        raise httpx2.ReadTimeout(message, request=request)

    with pytest.raises(LlmUnavailableError, match="could not be reached"):
        await locate_with(fail)
