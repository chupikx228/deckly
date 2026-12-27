import argparse
import sys
import time
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import TextIO

from deckly.application.exceptions import EncryptedDocumentError, UnreadableDocumentError
from deckly.infrastructure.documents.extraction import ExtractionDeadline
from deckly.infrastructure.documents.pdf import pdf_pages
from deckly.infrastructure.documents.pdf_guard import (
    DEADLINE_GRACE_SECONDS,
    MEMORY_CEILING_EXIT,
    Watchdog,
    limit_address_space,
)
from deckly.infrastructure.documents.pdf_output import (
    MAX_REFUSAL_DETAIL_CHARACTERS,
    PdfRefusal,
    PdfText,
    RefusedPdf,
)
from deckly.infrastructure.documents.units import read_units


@dataclass(frozen=True, slots=True)
class ExtractorArguments:
    document: Path
    max_characters: int
    deadline_seconds: float
    kill_bytes: int
    limit_bytes: int


def positive(value: str) -> int:
    number = int(value)
    if number < 1:
        message = f"{value} is not a positive integer"
        raise argparse.ArgumentTypeError(message)
    return number


def positive_seconds(value: str) -> float:
    seconds = float(value)
    if not 0 < seconds < float("inf"):
        message = f"{value} is not a positive number of seconds"
        raise argparse.ArgumentTypeError(message)
    return seconds


def parse_arguments(argv: Sequence[str]) -> ExtractorArguments:
    parser = argparse.ArgumentParser(prog="deckly-pdf-extractor")
    parser.add_argument("--max-characters", type=positive, required=True)
    parser.add_argument("--deadline-seconds", type=positive_seconds, required=True)
    parser.add_argument("--kill-bytes", type=positive, required=True)
    parser.add_argument("--limit-bytes", type=positive, required=True)
    parser.add_argument("document", type=Path)
    namespace = parser.parse_args(argv)
    return ExtractorArguments(
        document=Path(str(namespace.document)),
        max_characters=int(namespace.max_characters),
        deadline_seconds=float(namespace.deadline_seconds),
        kill_bytes=int(namespace.kill_bytes),
        limit_bytes=int(namespace.limit_bytes),
    )


def extract(content: bytes, max_characters: int, deadline: ExtractionDeadline) -> PdfText | RefusedPdf:
    try:
        return PdfText.from_units(read_units(pdf_pages(content, deadline), max_characters))
    except EncryptedDocumentError as error:
        return RefusedPdf(refusal=PdfRefusal.ENCRYPTED, detail=str(error)[:MAX_REFUSAL_DETAIL_CHARACTERS])
    except UnreadableDocumentError as error:
        refusal = PdfRefusal.TIMEOUT if deadline.expired() else PdfRefusal.UNREADABLE
        return RefusedPdf(refusal=refusal, detail=str(error)[:MAX_REFUSAL_DETAIL_CHARACTERS])


def answer(arguments: ExtractorArguments) -> str | None:
    try:
        deadline = ExtractionDeadline.after(arguments.deadline_seconds)
        content = arguments.document.read_bytes()
        return extract(content, arguments.max_characters, deadline).model_dump_json()
    except MemoryError:
        return None


def main(arguments: ExtractorArguments, out: TextIO = sys.stdout) -> None:
    answered = answer(arguments)
    if answered is None:
        raise SystemExit(MEMORY_CEILING_EXIT)
    out.write(answered)


def run(argv: Sequence[str]) -> None:
    arguments = parse_arguments(argv)
    limit_address_space(arguments.limit_bytes)
    expires_at = time.monotonic() + arguments.deadline_seconds + DEADLINE_GRACE_SECONDS
    Watchdog(kill_bytes=arguments.kill_bytes, expires_at=expires_at).start()
    main(arguments)


if __name__ == "__main__":
    run(sys.argv[1:])
