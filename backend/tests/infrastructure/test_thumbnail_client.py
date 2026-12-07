from collections.abc import Callable

import httpx2
import pytest

from deckly.infrastructure.media.client import MediaBlockedError, MediaRejectedError, MediaUnavailableError
from deckly.infrastructure.media.thumbnail import (
    JPEG_TYPE,
    PNG_TYPE,
    WEBP_TYPE,
    CommonsThumbnailClient,
    ThumbnailEndpoint,
    sniffed_image_type,
)
from tests.occlusion import INJECTED_INSTRUCTION_PNG

pytestmark = pytest.mark.anyio

URL = "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Heart.svg/960px-Heart.png"
MAX_BYTES = 100_000
USER_AGENT = "Deckly/test (https://example.com)"
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
WEBP = b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"\x00" * 64

type Handler = Callable[[httpx2.Request], httpx2.Response]


class Recorder:
    def __init__(self, respond: Handler) -> None:
        self.respond = respond
        self.requests: list[httpx2.Request] = []

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        return self.respond(request)


def client_for(handler: Handler, max_bytes: int = MAX_BYTES) -> CommonsThumbnailClient:
    endpoint = ThumbnailEndpoint(user_agent=USER_AGENT, timeout_seconds=5, max_bytes=max_bytes)
    return CommonsThumbnailClient(endpoint, httpx2.MockTransport(handler))


def image(
    content: bytes = INJECTED_INSTRUCTION_PNG, status: int = 200, headers: dict[str, str] | None = None
) -> Handler:
    return lambda _: httpx2.Response(status, content=content, headers=headers)


@pytest.mark.parametrize(
    ("content", "expected"),
    [(INJECTED_INSTRUCTION_PNG, PNG_TYPE), (JPEG, JPEG_TYPE), (WEBP, WEBP_TYPE)],
    ids=["png", "jpeg", "webp"],
)
async def test_image_is_downloaded_with_its_sniffed_type(content: bytes, expected: str) -> None:
    thumbnail = await client_for(image(content, headers={"content-type": "text/html"})).download(URL)

    assert thumbnail.content == content
    assert thumbnail.image_type == expected


async def test_request_identifies_the_client_and_refuses_compressed_bodies() -> None:
    recorder = Recorder(image())

    await client_for(recorder).download(URL)

    (request,) = recorder.requests
    assert request.headers["user-agent"] == USER_AGENT
    assert request.headers["accept-encoding"] == "identity"
    assert str(request.url) == URL


@pytest.mark.parametrize(
    "url",
    [
        "https://evil.example/heart.png",
        "https://upload.wikimedia.org.evil.example/heart.png",
        "http://169.254.169.254/latest/meta-data",
        "file:///etc/passwd",
        "https://upload.wikimedia.org:8443/heart.png",
    ],
)
async def test_untrusted_url_is_rejected_without_a_request(url: str) -> None:
    recorder = Recorder(image())

    with pytest.raises(MediaRejectedError, match="trusted"):
        await client_for(recorder).download(url)

    assert recorder.requests == []


async def test_redirect_is_not_followed() -> None:
    recorder = Recorder(image(status=302, headers={"location": "https://evil.example/heart.png"}))

    with pytest.raises(MediaRejectedError, match="302"):
        await client_for(recorder).download(URL)

    assert len(recorder.requests) == 1


async def test_forbidden_is_blocked_and_server_errors_are_transient() -> None:
    with pytest.raises(MediaBlockedError):
        await client_for(image(status=403)).download(URL)
    with pytest.raises(MediaUnavailableError) as raised:
        await client_for(image(status=503, headers={"retry-after": "7"})).download(URL)
    assert raised.value.retry_after_seconds == 7
    with pytest.raises(MediaUnavailableError):
        await client_for(image(status=429)).download(URL)


async def test_missing_file_is_rejected() -> None:
    with pytest.raises(MediaRejectedError, match="404"):
        await client_for(image(status=404)).download(URL)


async def test_body_at_the_cap_is_kept_and_one_byte_more_is_rejected() -> None:
    at_cap = INJECTED_INSTRUCTION_PNG[:1000]

    assert (await client_for(image(at_cap), max_bytes=1000).download(URL)).content == at_cap
    with pytest.raises(MediaRejectedError, match="more than"):
        await client_for(image(INJECTED_INSTRUCTION_PNG[:1001]), max_bytes=1000).download(URL)


async def test_announced_length_over_the_cap_is_rejected_before_reading() -> None:
    handler = image(INJECTED_INSTRUCTION_PNG[:10], headers={"content-length": str(MAX_BYTES + 1)})

    with pytest.raises(MediaRejectedError):
        await client_for(handler).download(URL)


@pytest.mark.parametrize(
    "content",
    [b"<svg xmlns='http://www.w3.org/2000/svg'/>", b"GIF89a" + b"\x00" * 16, b"<html>", b"", b"RIFF1234WAVE"],
    ids=["svg", "gif", "html", "empty", "riff that is not webp"],
)
async def test_body_that_is_not_a_supported_image_is_rejected(content: bytes) -> None:
    with pytest.raises(MediaRejectedError, match="not a PNG"):
        await client_for(image(content)).download(URL)


async def test_transport_failure_is_transient() -> None:
    def fail(request: httpx2.Request) -> httpx2.Response:
        message = "connection refused"
        raise httpx2.ConnectError(message, request=request)

    with pytest.raises(MediaUnavailableError, match="could not be reached"):
        await client_for(fail).download(URL)


def test_sniffing_ignores_a_png_signature_that_is_not_at_the_start() -> None:
    assert sniffed_image_type(b"xx" + INJECTED_INSTRUCTION_PNG) is None
