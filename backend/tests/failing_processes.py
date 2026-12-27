import os
import sys
from collections.abc import Sequence
from typing import Final, NoReturn
from unittest.mock import patch
from uuid import UUID

import uvicorn
from fastapi import FastAPI

from deckly import main
from deckly.config import load_settings
from deckly.domain.document import Document
from deckly.domain.generation import GenerationRequest
from deckly.infrastructure.job_store import PostgresJobStore
from deckly.infrastructure.llm.client import LlmRejectedError
from deckly.worker.main import main as run_worker

MARKER_VARIABLE: Final = "DECKLY_TEST_ECHOED_MARKER"
APP_PROCESS: Final = "app"
WORKER_PROCESS: Final = "worker"


def fail_echoing_the_request() -> NoReturn:
    marker = os.environ[MARKER_VARIABLE]
    message = f"Anthropic answered 400: your prompt was {marker}"
    raise LlmRejectedError(message).answered(400, "invalid_request_error") from ValueError(marker)


class EchoingTopicModerator:
    async def allows(self, request: GenerationRequest, document: Document | None) -> bool:
        del request, document
        fail_echoing_the_request()


async def echoing_get_stored(store: PostgresJobStore, job_id: UUID) -> None:
    del store, job_id
    fail_echoing_the_request()


def app() -> FastAPI:
    patch.object(main, "build_topic_moderator", lambda *_: EchoingTopicModerator()).start()
    return main.create_app(load_settings())


def run(arguments: Sequence[str]) -> None:
    process, *rest = arguments
    if process == APP_PROCESS:
        uvicorn.run("tests.failing_processes:app", factory=True, port=int(rest[0]))
        return
    patch.object(PostgresJobStore, "get_stored", echoing_get_stored).start()
    run_worker()


if __name__ == "__main__":
    run(sys.argv[1:])
