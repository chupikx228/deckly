import base64

import httpx2

from deckly.infrastructure.llm.client import (
    LlmEndpoint,
    LlmReply,
    LlmResponseError,
    LlmUnavailableError,
    redact_credentials,
    status_error,
)
from deckly.infrastructure.llm.gemini_client import (
    API_KEY_HEADER,
    JSON_OUTPUT,
    PROVIDER,
    SINGLE_CANDIDATE,
    THINKING_LEVEL,
    generate_content_path,
    reply_from,
    retry_hint,
)
from deckly.infrastructure.provider_errors import response_error_code
from deckly.infrastructure.vision.client import VisionPrompt

MEDIA_RESOLUTION = "MEDIA_RESOLUTION_HIGH"


def vision_request_body(endpoint: LlmEndpoint, prompt: VisionPrompt) -> dict[str, object]:
    image = {"inlineData": {"mimeType": prompt.image_type, "data": base64.b64encode(prompt.image).decode()}}
    return {
        "systemInstruction": {"parts": [{"text": prompt.system}]},
        "contents": [{"role": "user", "parts": [image, {"text": prompt.user}]}],
        "generationConfig": {
            "candidateCount": SINGLE_CANDIDATE,
            "maxOutputTokens": endpoint.max_output_tokens,
            "responseMimeType": JSON_OUTPUT,
            "responseJsonSchema": prompt.response_schema,
            "mediaResolution": MEDIA_RESOLUTION,
            "thinkingConfig": {"thinkingLevel": THINKING_LEVEL},
        },
    }


class GeminiVisionClient:
    def __init__(self, endpoint: LlmEndpoint, transport: httpx2.AsyncBaseTransport | None = None) -> None:
        self._endpoint = endpoint
        self._path = generate_content_path(endpoint.model)
        self._client = httpx2.AsyncClient(
            base_url=endpoint.base_url,
            headers={API_KEY_HEADER: endpoint.api_key},
            timeout=endpoint.timeout_seconds,
            transport=transport,
        )

    async def locate(self, prompt: VisionPrompt) -> LlmReply:
        try:
            response = await self._client.post(self._path, json=vision_request_body(self._endpoint, prompt))
        except httpx2.TransportError as error:
            message = f"{PROVIDER} could not be reached: {type(error).__name__}"
            raise LlmUnavailableError(message) from error
        except httpx2.HTTPError as error:
            message = f"{PROVIDER} request failed: {type(error).__name__}"
            raise LlmResponseError(message) from error
        if not response.is_success:
            raise status_error(
                PROVIDER,
                response.status_code,
                redact_credentials(response.text, self._endpoint.api_key),
                retry_hint(response),
            ).coded(response_error_code(response))
        return reply_from(response)

    async def aclose(self) -> None:
        await self._client.aclose()
