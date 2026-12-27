import logging
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException
from starlette.types import Scope

from deckly.application.exceptions import (
    ApplicationError,
    IdempotencyKeyConflictError,
    NoValidContentError,
    RateLimitedError,
    RetryableError,
    UpstreamUnavailableError,
)
from deckly.domain.exceptions import (
    ArticleBlockedByRobotsError,
    ArticleHasNoTextError,
    ArticleUnavailableError,
    ChatTurnTooLargeError,
    DocumentNotFoundError,
    DocumentNotSupportedForGenerationError,
    DocumentRegenerationUnsupportedError,
    DocumentTooLargeError,
    DomainError,
    InvalidDocumentError,
    InvalidGenerationRequestError,
    JobAlreadyTerminalError,
    JobNotFoundError,
    RecordingTooLongError,
    RecordingUnavailableError,
    TopicRejectedError,
    UnsupportedArticleUrlError,
    UnsupportedDocumentError,
    UnsupportedRecordingUrlError,
)
from deckly.domain.job import FailureCode
from deckly.transport.problem import PROBLEM_JSON_MEDIA_TYPE, ErrorCode, Problem

RETRY_AFTER_HEADER = "Retry-After"
MAX_DESCRIBED_VALIDATION_ERRORS = 10

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class ProblemKind:
    status: HTTPStatus
    code: ErrorCode
    title: str


VALIDATION_FAILED = ProblemKind(HTTPStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "Validation failed")
INTERNAL_ERROR = ProblemKind(HTTPStatus.INTERNAL_SERVER_ERROR, ErrorCode.INTERNAL_ERROR, "Internal error")

HTTP_ERROR_KINDS: Mapping[int, ProblemKind] = {
    HTTPStatus.BAD_REQUEST: VALIDATION_FAILED,
    HTTPStatus.NOT_FOUND: ProblemKind(HTTPStatus.NOT_FOUND, ErrorCode.ROUTE_NOT_FOUND, "Route not found"),
    HTTPStatus.METHOD_NOT_ALLOWED: ProblemKind(
        HTTPStatus.METHOD_NOT_ALLOWED, ErrorCode.METHOD_NOT_ALLOWED, "Method not allowed"
    ),
}

PROBLEM_KINDS: Mapping[type[Exception], ProblemKind] = {
    InvalidGenerationRequestError: VALIDATION_FAILED,
    JobNotFoundError: ProblemKind(HTTPStatus.NOT_FOUND, ErrorCode.JOB_NOT_FOUND, "Job not found"),
    JobAlreadyTerminalError: ProblemKind(
        HTTPStatus.CONFLICT, ErrorCode.JOB_ALREADY_TERMINAL, "Job already terminal"
    ),
    IdempotencyKeyConflictError: ProblemKind(
        HTTPStatus.CONFLICT, ErrorCode.IDEMPOTENCY_KEY_CONFLICT, "Idempotency key conflict"
    ),
    TopicRejectedError: ProblemKind(
        HTTPStatus.UNPROCESSABLE_ENTITY, ErrorCode.TOPIC_REJECTED, "Topic rejected"
    ),
    DocumentRegenerationUnsupportedError: ProblemKind(
        HTTPStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.DOCUMENT_REGENERATION_UNSUPPORTED,
        "Document regeneration unsupported",
    ),
    DocumentNotSupportedForGenerationError: ProblemKind(
        HTTPStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.DOCUMENT_NOT_SUPPORTED_FOR_GENERATION,
        "Document not supported for generation",
    ),
    RateLimitedError: ProblemKind(HTTPStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED, "Rate limited"),
    UpstreamUnavailableError: ProblemKind(
        HTTPStatus.SERVICE_UNAVAILABLE, ErrorCode.UPSTREAM_UNAVAILABLE, "Upstream unavailable"
    ),
    NoValidContentError: ProblemKind(
        HTTPStatus.SERVICE_UNAVAILABLE, ErrorCode.NO_VALID_CONTENT, "No valid content"
    ),
    InvalidDocumentError: VALIDATION_FAILED,
    DocumentNotFoundError: ProblemKind(
        HTTPStatus.NOT_FOUND, ErrorCode.DOCUMENT_NOT_FOUND, "Document not found"
    ),
    DocumentTooLargeError: ProblemKind(
        HTTPStatus.REQUEST_ENTITY_TOO_LARGE, ErrorCode.DOCUMENT_TOO_LARGE, "Document too large"
    ),
    UnsupportedDocumentError: ProblemKind(
        HTTPStatus.UNSUPPORTED_MEDIA_TYPE, ErrorCode.UNSUPPORTED_DOCUMENT_TYPE, "Unsupported document type"
    ),
    RecordingTooLongError: ProblemKind(
        HTTPStatus.UNPROCESSABLE_ENTITY, ErrorCode.RECORDING_TOO_LONG, "Recording too long"
    ),
    UnsupportedRecordingUrlError: ProblemKind(
        HTTPStatus.UNPROCESSABLE_ENTITY, ErrorCode.UNSUPPORTED_RECORDING_URL, "Unsupported recording URL"
    ),
    RecordingUnavailableError: ProblemKind(
        HTTPStatus.UNPROCESSABLE_ENTITY, ErrorCode.RECORDING_UNAVAILABLE, "Recording unavailable"
    ),
    UnsupportedArticleUrlError: ProblemKind(
        HTTPStatus.UNPROCESSABLE_ENTITY, ErrorCode.UNSUPPORTED_ARTICLE_URL, "Unsupported article URL"
    ),
    ArticleUnavailableError: ProblemKind(
        HTTPStatus.UNPROCESSABLE_ENTITY, ErrorCode.ARTICLE_UNAVAILABLE, "Article unavailable"
    ),
    ArticleBlockedByRobotsError: ProblemKind(
        HTTPStatus.UNPROCESSABLE_ENTITY, ErrorCode.ARTICLE_BLOCKED_BY_ROBOTS, "Article blocked by robots.txt"
    ),
    ArticleHasNoTextError: ProblemKind(
        HTTPStatus.UNPROCESSABLE_ENTITY, ErrorCode.ARTICLE_HAS_NO_TEXT, "Article has no text"
    ),
    ChatTurnTooLargeError: ProblemKind(
        HTTPStatus.REQUEST_ENTITY_TOO_LARGE, ErrorCode.CHAT_TURN_TOO_LARGE, "Chat turn too large"
    ),
}


FAILURE_KINDS: Mapping[FailureCode, ProblemKind] = {
    FailureCode.PROVIDER_UNAVAILABLE: ProblemKind(
        HTTPStatus.OK, ErrorCode.PROVIDER_UNAVAILABLE, "Provider unavailable"
    ),
    FailureCode.NO_VALID_CONTENT: ProblemKind(HTTPStatus.OK, ErrorCode.NO_VALID_CONTENT, "No valid content"),
    FailureCode.GENERATION_FAILED: ProblemKind(
        HTTPStatus.OK, ErrorCode.GENERATION_FAILED, "Generation failed"
    ),
    FailureCode.DOCUMENT_UNREADABLE: ProblemKind(
        HTTPStatus.OK, ErrorCode.DOCUMENT_UNREADABLE, "Document unreadable"
    ),
    FailureCode.DOCUMENT_ENCRYPTED: ProblemKind(
        HTTPStatus.OK, ErrorCode.DOCUMENT_ENCRYPTED, "Document encrypted"
    ),
    FailureCode.DOCUMENT_HAS_NO_TEXT: ProblemKind(
        HTTPStatus.OK, ErrorCode.DOCUMENT_HAS_NO_TEXT, "Document has no text"
    ),
    FailureCode.DOCUMENT_NOT_FOUND: ProblemKind(
        HTTPStatus.OK, ErrorCode.DOCUMENT_NOT_FOUND, "Document not found"
    ),
    FailureCode.DOCUMENT_REJECTED: ProblemKind(
        HTTPStatus.OK, ErrorCode.DOCUMENT_REJECTED, "Document rejected"
    ),
}


def find_problem_kind(exc: Exception) -> ProblemKind | None:
    for cls in type(exc).__mro__:
        kind = PROBLEM_KINDS.get(cls)
        if kind is not None:
            return kind
    return None


def describe_validation_errors(exc: RequestValidationError) -> str:
    errors = exc.errors()
    described = [describe_validation_error(error) for error in errors[:MAX_DESCRIBED_VALIDATION_ERRORS]]
    omitted = len(errors) - len(described)
    if omitted > 0:
        described.append(f"{omitted} more errors omitted")
    return "; ".join(described)


def describe_validation_error(error: Mapping[str, object]) -> str:
    location = error.get("loc")
    path = ".".join(str(part) for part in location) if isinstance(location, tuple | list) else ""
    return f"{path}: {error.get('msg')}"


class ProblemResponder:
    def __init__(
        self,
        problem_type_base_url: str,
        *,
        route_of: Callable[[Scope], str],
        known_method: Callable[[object], str],
    ) -> None:
        self._problem_type_base_url = problem_type_base_url.rstrip("/")
        self._route_of = route_of
        self._known_method = known_method

    def describe(
        self,
        kind: ProblemKind,
        *,
        status: int | None = None,
        detail: str | None = None,
        retry_after_seconds: int | None = None,
    ) -> Problem:
        return Problem(
            type=self._type_url(kind.code),
            title=kind.title,
            status=status or kind.status,
            code=kind.code,
            detail=detail,
            retry_after_seconds=retry_after_seconds,
        )

    def describe_failure(self, code: FailureCode) -> Problem:
        return self.describe(FAILURE_KINDS[code])

    def respond(
        self,
        kind: ProblemKind,
        *,
        status: int | None = None,
        detail: str | None = None,
        retry_after_seconds: int | None = None,
    ) -> JSONResponse:
        problem = self.describe(kind, status=status, detail=detail, retry_after_seconds=retry_after_seconds)
        headers = {} if retry_after_seconds is None else {RETRY_AFTER_HEADER: str(retry_after_seconds)}
        return JSONResponse(
            content=problem.model_dump(mode="json", by_alias=True, exclude_none=True),
            status_code=problem.status,
            media_type=PROBLEM_JSON_MEDIA_TYPE,
            headers=headers,
        )

    async def handle_known_error(self, request: Request, exc: Exception) -> JSONResponse:
        kind = find_problem_kind(exc)
        if kind is None:
            return await self.handle_unexpected_error(request, exc)
        retry_after_seconds = exc.retry_after_seconds if isinstance(exc, RetryableError) else None
        return self.respond(kind, retry_after_seconds=retry_after_seconds)

    async def handle_validation_error(self, _request: Request, exc: RequestValidationError) -> JSONResponse:
        return self.respond(VALIDATION_FAILED, detail=describe_validation_errors(exc))

    async def handle_http_error(self, _request: Request, exc: HTTPException) -> JSONResponse:
        kind = HTTP_ERROR_KINDS.get(exc.status_code)
        response = (
            self.respond(INTERNAL_ERROR, status=exc.status_code)
            if kind is None
            else self.respond(kind, detail=exc.detail)
        )
        response.headers.update(exc.headers or {})
        return response

    async def handle_unexpected_error(self, request: Request, exc: Exception) -> JSONResponse:
        logger.error(
            "unhandled_exception",
            exc_info=exc,
            extra={"method": self._known_method(request.method), "route": self._route_of(request.scope)},
        )
        return self.respond(INTERNAL_ERROR)

    def _type_url(self, code: ErrorCode) -> str:
        return f"{self._problem_type_base_url}/{code.lower().replace('_', '-')}"


def register_error_handlers(
    app: FastAPI,
    problem_type_base_url: str,
    *,
    route_of: Callable[[Scope], str],
    known_method: Callable[[object], str],
) -> None:
    responder = ProblemResponder(problem_type_base_url, route_of=route_of, known_method=known_method)
    app.state.problem_responder = responder
    app.exception_handler(DomainError)(responder.handle_known_error)
    app.exception_handler(ApplicationError)(responder.handle_known_error)
    app.exception_handler(RequestValidationError)(responder.handle_validation_error)
    app.exception_handler(HTTPException)(responder.handle_http_error)
    app.exception_handler(Exception)(responder.handle_unexpected_error)
