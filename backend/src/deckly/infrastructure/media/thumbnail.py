from collections.abc import Mapping
from dataclasses import dataclass, field
from http import HTTPStatus
from types import MappingProxyType

import httpx2

from deckly.infrastructure.media.client import (
    MediaBlockedError,
    MediaRejectedError,
    MediaUnavailableError,
)
from deckly.infrastructure.media.licensing import is_trusted_url
from deckly.infrastructure.resilience import RETRY_AFTER_HEADER, is_transient_status, parse_retry_after

PROVIDER = "Wikimedia upload"
USER_AGENT_HEADER = "User-Agent"
ACCEPT_ENCODING_HEADER = "Accept-Encoding"
CONTENT_LENGTH_HEADER = "content-length"
IDENTITY_ENCODING = "identity"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
JPEG_MAGIC = b"\xff\xd8\xff"
RIFF_MAGIC = b"RIFF"
WEBP_MAGIC = b"WEBP"
WEBP_MAGIC_OFFSET = 8
PNG_TYPE = "image/png"
JPEG_TYPE = "image/jpeg"
WEBP_TYPE = "image/webp"
IMAGE_MAGICS: Mapping[bytes, str] = MappingProxyType({PNG_MAGIC: PNG_TYPE, JPEG_MAGIC: JPEG_TYPE})


@dataclass(frozen=True, slots=True)
class ThumbnailEndpoint:
    user_agent: str
    timeout_seconds: float
    max_bytes: int


@dataclass(frozen=True, slots=True)
class Thumbnail:
    content: bytes = field(repr=False)
    image_type: str


def sniffed_image_type(content: bytes) -> str | None:
    for magic, image_type in IMAGE_MAGICS.items():
        if content.startswith(magic):
            return image_type
    if content.startswith(RIFF_MAGIC) and content[WEBP_MAGIC_OFFSET:].startswith(WEBP_MAGIC):
        return WEBP_TYPE
    return None


def declared_length(response: httpx2.Response) -> int | None:
    value = response.headers.get(CONTENT_LENGTH_HEADER)
    if value is None or not value.isascii() or not value.isdigit():
        return None
    return int(value)


def status_error(response: httpx2.Response) -> Exception:
    status = response.status_code
    message = f"{PROVIDER} answered {status}"
    if status == HTTPStatus.FORBIDDEN:
        return MediaBlockedError(message)
    if is_transient_status(status):
        retry_after = parse_retry_after(response.headers.get(RETRY_AFTER_HEADER))
        return MediaUnavailableError(message, retry_after_seconds=retry_after)
    return MediaRejectedError(message)


async def capped_content(response: httpx2.Response, max_bytes: int) -> bytes:
    length = declared_length(response)
    if length is not None and length > max_bytes:
        message = f"{PROVIDER} announced {length} bytes, more than the {max_bytes} allowed"
        raise MediaRejectedError(message)
    body = bytearray()
    async for chunk in response.aiter_bytes():
        body.extend(chunk)
        if len(body) > max_bytes:
            message = f"{PROVIDER} sent more than the {max_bytes} bytes allowed"
            raise MediaRejectedError(message)
    return bytes(body)


class CommonsThumbnailClient:
    def __init__(
        self, endpoint: ThumbnailEndpoint, transport: httpx2.AsyncBaseTransport | None = None
    ) -> None:
        self._max_bytes = endpoint.max_bytes
        self._client = httpx2.AsyncClient(
            headers={USER_AGENT_HEADER: endpoint.user_agent, ACCEPT_ENCODING_HEADER: IDENTITY_ENCODING},
            timeout=endpoint.timeout_seconds,
            follow_redirects=False,
            trust_env=False,
            transport=transport,
        )

    async def download(self, url: str) -> Thumbnail:
        if not is_trusted_url(url):
            message = f"{PROVIDER} thumbnail url is not on a trusted host"
            raise MediaRejectedError(message)
        try:
            async with self._client.stream("GET", url) as response:
                if response.status_code != HTTPStatus.OK:
                    raise status_error(response)
                content = await capped_content(response, self._max_bytes)
        except httpx2.TransportError as error:
            message = f"{PROVIDER} could not be reached: {type(error).__name__}"
            raise MediaUnavailableError(message) from error
        except httpx2.HTTPError as error:
            message = f"{PROVIDER} request failed: {type(error).__name__}"
            raise MediaRejectedError(message) from error
        image_type = sniffed_image_type(content)
        if image_type is None:
            message = f"{PROVIDER} sent a thumbnail that is not a PNG, JPEG or WebP image"
            raise MediaRejectedError(message)
        return Thumbnail(content=content, image_type=image_type)

    async def aclose(self) -> None:
        await self._client.aclose()
