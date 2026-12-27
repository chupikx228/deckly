import asyncio
import json
import os
import socket
import sys
import time
from asyncio.subprocess import STDOUT, Process
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, replace
from http import HTTPStatus
from pathlib import Path
from uuid import uuid4

import httpx2
import pytest
from arq.connections import ArqRedis

from deckly.config import Settings
from deckly.infrastructure.queue import GENERATION_TASK
from deckly.main import API_PREFIX
from tests.failing_processes import APP_PROCESS, MARKER_VARIABLE, WORKER_PROCESS
from tests.integration.conftest import open_queue_pool

pytestmark = [pytest.mark.integration, pytest.mark.anyio]

BACKEND = Path(__file__).parents[2]
ISOLATED_REDIS_DATABASE = 15
STARTUP_SECONDS = 60.0
POLL_SECONDS = 0.1


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        address: tuple[str, int] = probe.getsockname()
        return address[1]


@dataclass(frozen=True, slots=True)
class RunningProcess:
    output: Path
    process: Process

    def text(self) -> str:
        return self.output.read_text()

    def lines(self) -> list[dict[str, object]]:
        parsed = (json.loads(line) for line in self.text().splitlines() if line.startswith("{"))
        return [{str(key): value for key, value in line.items()} for line in parsed]

    async def wait_for(self, fragment: str) -> None:
        deadline = time.monotonic() + STARTUP_SECONDS
        while fragment not in self.text():
            assert self.process.returncode is None, self.text()
            assert time.monotonic() < deadline, self.text()
            await asyncio.sleep(POLL_SECONDS)


@asynccontextmanager
async def started(
    arguments: list[str], environment: dict[str, str], output: Path
) -> AsyncIterator[RunningProcess]:
    with output.open("wb") as sink:
        process = await asyncio.create_subprocess_exec(
            sys.executable,
            "-m",
            "tests.failing_processes",
            *arguments,
            cwd=BACKEND,
            env={**os.environ, **environment},
            stdout=sink,
            stderr=STDOUT,
        )
        try:
            yield RunningProcess(output=output, process=process)
        finally:
            process.terminate()
            async with asyncio.timeout(STARTUP_SECONDS):
                await process.wait()


@pytest.fixture
def marker() -> str:
    return f"echoed{uuid4().hex}"


@pytest.fixture
def isolated(settings: Settings) -> Settings:
    redis_url = settings.redis.url
    url = f"redis://{redis_url.host}:{redis_url.port}/{ISOLATED_REDIS_DATABASE}"
    values = {**settings.redis.model_dump(), "url": url}
    return replace(settings, redis=type(settings.redis).model_validate(values))


@pytest.fixture
async def isolated_queue(isolated: Settings) -> AsyncIterator[ArqRedis]:
    pool = await open_queue_pool(isolated)
    await pool.flushdb()
    try:
        yield pool
    finally:
        await pool.flushdb()
        await pool.aclose()


def environment(isolated: Settings, marker: str) -> dict[str, str]:
    return {
        "DECKLY_REDIS_URL": str(isolated.redis.url),
        "DECKLY_OBSERVABILITY_WORKER_METRICS_PORT": str(free_port()),
        MARKER_VARIABLE: marker,
    }


@pytest.mark.usefixtures("isolated_queue")
async def test_the_real_server_logs_a_failed_request_without_the_provider_text(
    isolated: Settings, marker: str, tmp_path: Path
) -> None:
    port = free_port()
    arguments = [APP_PROCESS, str(port)]

    async with started(arguments, environment(isolated, marker), tmp_path / "server.log") as server:
        await server.wait_for("Application startup complete")
        async with httpx2.AsyncClient(base_url=f"http://127.0.0.1:{port}") as client:
            response = await client.post(
                f"{API_PREFIX}/generations",
                json={"topic": "Road signs", "language": "en", "cardCount": 5},
                headers={"X-Client-Id": str(uuid4()), "Idempotency-Key": str(uuid4())},
            )
        await server.wait_for("Exception in ASGI application")

    assert response.status_code == HTTPStatus.INTERNAL_SERVER_ERROR
    assert marker not in response.text
    assert marker not in server.text()
    failures = {
        str(line["message"]).strip(): str(line["exception"]) for line in server.lines() if "exception" in line
    }
    assert set(failures) == {"unhandled_exception", "Exception in ASGI application"}
    for traceback in failures.values():
        assert "LlmRejectedError status=400 code=invalid_request_error" in traceback
        assert "ValueError" in traceback


async def test_the_real_worker_logs_a_failed_job_without_the_provider_text(
    isolated: Settings, isolated_queue: ArqRedis, marker: str, tmp_path: Path
) -> None:
    job_id = str(uuid4())
    await isolated_queue.enqueue_job(GENERATION_TASK, job_id, {}, _job_id=job_id)

    async with started([WORKER_PROCESS], environment(isolated, marker), tmp_path / "worker.log") as worker:
        await worker.wait_for(" failed, ")

    assert marker not in worker.text()
    [failed] = [line for line in worker.lines() if " failed, " in str(line["message"])]
    assert str(failed["message"]).endswith(
        "LlmRejectedError: deckly.infrastructure.llm.client.LlmRejectedError "
        "status=400 code=invalid_request_error"
    )
    assert "status=400 code=invalid_request_error" in str(failed["exception"])
