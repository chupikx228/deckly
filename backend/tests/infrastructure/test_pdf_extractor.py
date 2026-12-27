import io
from pathlib import Path

import pytest

from deckly.infrastructure.documents import pdf_extractor
from deckly.infrastructure.documents.extraction import ExtractionDeadline
from deckly.infrastructure.documents.pdf_extractor import ExtractorArguments, extract, main, parse_arguments
from deckly.infrastructure.documents.pdf_guard import MEMORY_CEILING_EXIT
from deckly.infrastructure.documents.pdf_output import PDF_OUTPUT, PdfRefusal, PdfText, RefusedPdf
from tests.document_files import TOPIC_TEXT, aes_256_pdf, text_pdf
from tests.documents import pdf_bytes

VALID_ARGUMENTS = (
    "--max-characters=10",
    "--deadline-seconds=1.5",
    "--kill-bytes=3",
    "--limit-bytes=4",
    "--",
    "a.pdf",
)


def arguments(document: Path) -> ExtractorArguments:
    return ExtractorArguments(
        document=document, max_characters=4000, deadline_seconds=30.0, kill_bytes=1, limit_bytes=1
    )


def test_arguments_are_read_as_numbers_and_a_path() -> None:
    assert parse_arguments(VALID_ARGUMENTS) == ExtractorArguments(
        document=Path("a.pdf"), max_characters=10, deadline_seconds=1.5, kill_bytes=3, limit_bytes=4
    )


@pytest.mark.parametrize(
    "bad",
    ["--max-characters=0", "--kill-bytes=0", "--limit-bytes=-1"]
    + [f"--deadline-seconds={value}" for value in ("0", "-1", "inf", "nan", "soon")],
)
def test_limit_that_is_not_a_positive_number_is_refused(bad: str) -> None:
    name = bad.partition("=")[0]
    changed = [bad if argument.startswith(name) else argument for argument in VALID_ARGUMENTS]

    with pytest.raises(SystemExit) as raised:
        parse_arguments(changed)

    assert raised.value.code == 2


def test_document_is_answered_with_its_cleaned_pages_and_skipped_units(tmp_path: Path) -> None:
    document = tmp_path / "copy"
    document.write_bytes(text_pdf(TOPIC_TEXT, None, TOPIC_TEXT))
    out = io.StringIO()

    main(arguments(document), out)

    answered = PDF_OUTPUT.validate_json(out.getvalue())
    assert isinstance(answered, PdfText)
    assert [(page.number, page.text) for page in answered.pages] == [(1, TOPIC_TEXT), (3, TOPIC_TEXT)]
    assert (answered.blank, answered.garbled) == (1, 0)


def test_running_out_of_memory_leaves_with_the_ceiling_status_and_no_answer(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    def exhausted(*_: object) -> None:
        raise MemoryError

    monkeypatch.setattr(pdf_extractor, "extract", exhausted)
    document = tmp_path / "copy"
    document.write_bytes(b"")
    out = io.StringIO()

    with pytest.raises(SystemExit) as raised:
        main(arguments(document), out)

    assert raised.value.code == MEMORY_CEILING_EXIT
    assert out.getvalue() == ""


@pytest.mark.parametrize(
    ("content", "now", "refusal"),
    [
        (aes_256_pdf(), 0.0, PdfRefusal.ENCRYPTED),
        (pdf_bytes(), 0.0, PdfRefusal.UNREADABLE),
        (text_pdf(TOPIC_TEXT), 2.0, PdfRefusal.TIMEOUT),
    ],
    ids=["encrypted", "damaged", "late"],
)
def test_refusal_names_its_cause(content: bytes, now: float, refusal: PdfRefusal) -> None:
    answered = extract(content, 4000, ExtractionDeadline(expires_at=1.0, clock=lambda: now))

    assert isinstance(answered, RefusedPdf)
    assert answered.refusal is refusal
