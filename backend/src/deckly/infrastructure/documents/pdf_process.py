import asyncio
import logging
import os
import sys
import tempfile
from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Protocol
from uuid import UUID

from pydantic import ValidationError

from deckly.application.exceptions import EncryptedDocumentError, UnreadableDocumentError
from deckly.infrastructure.documents.pdf_guard import DEADLINE_EXIT, MEMORY_CEILING_EXIT
from deckly.infrastructure.documents.pdf_output import PDF_OUTPUT, PdfRefusal, RefusedPdf
from deckly.infrastructure.documents.units import UnitsRead
from deckly.infrastructure.gate import MeteredGate
from deckly.infrastructure.observability.metrics import Metrics
from deckly.infrastructure.transcription.process import Finished, Stop, supervise

logger = logging.getLogger(__name__)

EXTRACTOR_MODULE = "deckly.infrastructure.documents.pdf_extractor"
EXTRACTOR_COMMAND = (sys.executable, "-I", "-m", EXTRACTOR_MODULE)
WORKDIR_PREFIX = "deckly-pdf-"
READ_CHUNK_BYTES = 64 * 1024
MAX_JSON_BYTES_PER_CHARACTER = 6
OUTPUT_OVERHEAD_BYTES = 64 * 1024
SINGLE_MALLOC_ARENA = "1"


class PdfParseReason(StrEnum):
    OK = "ok"
    UNREADABLE = "unreadable"
    ENCRYPTED = "encrypted"
    MEMORY_CEILING = "memory_ceiling"
    TIMEOUT = "timeout"
    CRASH = "crash"
    INVALID_OUTPUT = "invalid_output"


REFUSAL_REASONS = {
    PdfRefusal.UNREADABLE: PdfParseReason.UNREADABLE,
    PdfRefusal.ENCRYPTED: PdfParseReason.ENCRYPTED,
    PdfRefusal.TIMEOUT: PdfParseReason.TIMEOUT,
}


class PdfReader(Protocol):
    async def read(self, document_id: UUID, content: bytes) -> UnitsRead: ...


@dataclass(frozen=True, slots=True)
class PdfAnswer:
    reason: PdfParseReason
    result: UnitsRead | UnreadableDocumentError


def refused(reason: PdfParseReason, message: str) -> PdfAnswer:
    error = EncryptedDocumentError if reason is PdfParseReason.ENCRYPTED else UnreadableDocumentError
    return PdfAnswer(reason=reason, result=error(message))


@dataclass(frozen=True, slots=True)
class PdfExtractorInvocation:
    max_characters: int
    deadline_seconds: float
    kill_bytes: int
    limit_bytes: int
    command: tuple[str, ...] = EXTRACTOR_COMMAND

    @property
    def max_output_bytes(self) -> int:
        return self.max_characters * MAX_JSON_BYTES_PER_CHARACTER + OUTPUT_OVERHEAD_BYTES

    def arguments(self, document: Path) -> list[str]:
        return [
            *self.command,
            f"--max-characters={self.max_characters}",
            f"--deadline-seconds={self.deadline_seconds}",
            f"--kill-bytes={self.kill_bytes}",
            f"--limit-bytes={self.limit_bytes}",
            "--",
            str(document),
        ]

    @staticmethod
    def environment(workdir: Path) -> dict[str, str]:
        return {
            "HOME": str(workdir),
            "TMPDIR": str(workdir),
            "PATH": "",
            "LC_ALL": "C.UTF-8",
            "MALLOC_ARENA_MAX": SINGLE_MALLOC_ARENA,
        }


def write_private_copy(directory: Path, content: bytes) -> Path:
    descriptor, name = tempfile.mkstemp(dir=directory)
    with os.fdopen(descriptor, "wb") as file:
        file.write(content)
    return Path(name)


@asynccontextmanager
async def private_copy(content: bytes) -> AsyncIterator[Path]:
    with TemporaryDirectory(prefix=WORKDIR_PREFIX) as directory:
        writing = asyncio.create_task(asyncio.to_thread(write_private_copy, Path(directory), content))
        try:
            document = await asyncio.shield(writing)
        except asyncio.CancelledError:
            await asyncio.wait({writing})
            raise
        yield document


async def read_capped(source: asyncio.StreamReader, stop: Stop, limit: int) -> bytes | None:
    output = bytearray()
    while chunk := await source.read(READ_CHUNK_BYTES):
        output += chunk
        if len(output) > limit:
            stop()
            return None
    return bytes(output)


def exit_reason(returncode: int) -> PdfParseReason:
    if returncode == MEMORY_CEILING_EXIT:
        return PdfParseReason.MEMORY_CEILING
    return PdfParseReason.TIMEOUT if returncode == DEADLINE_EXIT else PdfParseReason.CRASH


def interpret(finished: Finished[bytes | None]) -> PdfAnswer:
    if finished.output is None:
        return refused(PdfParseReason.INVALID_OUTPUT, "the PDF extractor wrote more than its output cap")
    if finished.returncode != 0:
        message = f"the PDF extractor exited {finished.returncode}"
        return refused(exit_reason(finished.returncode), message)
    try:
        output = PDF_OUTPUT.validate_json(finished.output)
    except ValidationError:
        return refused(PdfParseReason.INVALID_OUTPUT, "the PDF extractor answered in an unexpected shape")
    if isinstance(output, RefusedPdf):
        return refused(REFUSAL_REASONS[output.refusal], output.detail)
    return PdfAnswer(reason=PdfParseReason.OK, result=output.units())


@dataclass(frozen=True, slots=True)
class SubprocessPdfReader:
    invocation: PdfExtractorInvocation
    gate: MeteredGate
    metrics: Metrics

    async def read(self, document_id: UUID, content: bytes) -> UnitsRead:
        async with self.gate.slot(), private_copy(content) as document:
            answer = await self._ask(self.invocation.arguments(document), document.parent)
        self.metrics.pdf_parses.labels(reason=answer.reason).inc()
        if isinstance(answer.result, UnreadableDocumentError):
            logger.warning(
                "pdf_parse_refused",
                extra={
                    "document_id": str(document_id),
                    "reason": answer.reason,
                    "error": type(answer.result).__name__,
                },
            )
            raise answer.result
        return answer.result

    async def _ask(self, arguments: Sequence[str], workdir: Path) -> PdfAnswer:
        limit = self.invocation.max_output_bytes
        try:
            async with asyncio.timeout(self.invocation.deadline_seconds):
                finished = await supervise(
                    arguments,
                    environment=self.invocation.environment(workdir),
                    workdir=workdir,
                    consume=lambda source, stop: read_capped(source, stop, limit),
                )
        except TimeoutError:
            message = "reading the document took longer than its extraction deadline"
            return refused(PdfParseReason.TIMEOUT, message)
        return interpret(finished)
