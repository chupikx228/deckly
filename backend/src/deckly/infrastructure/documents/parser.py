import asyncio
import logging
import time
from collections.abc import Callable, Generator, Mapping
from dataclasses import dataclass
from types import MappingProxyType

from deckly.application.exceptions import DocumentHasNoTextError, UnreadableDocumentError
from deckly.application.ports import SourceMaterial
from deckly.application.progress import ProgressReport, no_progress
from deckly.domain.document import Document, DocumentFormat
from deckly.domain.source import CitationUnit, DocumentSource, Source, WebSource
from deckly.domain.text import visible_length
from deckly.infrastructure.documents.extraction import ExtractedUnit, ExtractionDeadline, MonotonicClock
from deckly.infrastructure.documents.pdf_process import PdfReader
from deckly.infrastructure.documents.plain_text import plain_text
from deckly.infrastructure.documents.pptx import pptx_slides
from deckly.infrastructure.documents.units import UnitsRead, read_units
from deckly.infrastructure.search.cleaning import clean_title
from deckly.infrastructure.search.parser import MIN_VISIBLE_CHARACTERS

logger = logging.getLogger(__name__)

type UnitExtractor = Callable[[bytes, ExtractionDeadline], Generator[ExtractedUnit]]
type Citation = Callable[[Document, str, int], Source]


def unit_citation(unit: CitationUnit) -> Citation:
    def cite(document: Document, title: str, number: int) -> Source:
        return DocumentSource(title=title, document_id=document.document_id, unit=unit, number=number)

    return cite


def page_citation(document: Document, title: str, number: int) -> Source:
    del number
    if document.source_url is None:
        message = f"document {document.document_id} is a fetched page without its source url"
        raise UnreadableDocumentError(message)
    return WebSource(title=title, url=document.source_url, retrieved_at=document.uploaded_at)


CITATIONS: Mapping[DocumentFormat, Citation] = MappingProxyType(
    {
        DocumentFormat.PDF: unit_citation(CitationUnit.PAGE),
        DocumentFormat.PPTX: unit_citation(CitationUnit.SLIDE),
        DocumentFormat.TEXT: page_citation,
    }
)
IN_PROCESS_EXTRACTORS: Mapping[DocumentFormat, UnitExtractor] = MappingProxyType(
    {DocumentFormat.PPTX: pptx_slides, DocumentFormat.TEXT: plain_text}
)


@dataclass(frozen=True, slots=True)
class DocumentTextParser:
    max_characters: int
    deadline_seconds: float
    pdf: PdfReader
    clock: MonotonicClock = time.monotonic

    async def parse(
        self, document: Document, content: bytes, report: ProgressReport = no_progress
    ) -> tuple[SourceMaterial, ...]:
        del report
        cite = CITATIONS.get(document.document_format)
        if cite is None:
            message = f"documents of type {document.document_format} have no text reader"
            raise UnreadableDocumentError(message)
        extract = IN_PROCESS_EXTRACTORS.get(document.document_format)
        if extract is None:
            read = await self.pdf.read(document.document_id, content)
        else:
            read = await asyncio.to_thread(self._read, extract, content)
        return await asyncio.to_thread(self._material, document, read, cite)

    def _read(self, extract: UnitExtractor, content: bytes) -> UnitsRead:
        deadline = ExtractionDeadline.after(self.deadline_seconds, self.clock)
        return read_units(extract(content, deadline), self.max_characters)

    def _material(self, document: Document, read: UnitsRead, cite: Citation) -> tuple[SourceMaterial, ...]:
        title = clean_title(document.filename)
        visible = sum(visible_length(unit.text) for unit in read.kept)
        logger.log(
            logging.INFO if visible >= MIN_VISIBLE_CHARACTERS else logging.WARNING,
            "document_parsed",
            extra={
                "document_id": str(document.document_id),
                "content_type": document.document_format,
                "units": read.outcomes.total(),
                "unit_outcomes": dict(read.outcomes),
                "characters": read.characters,
                "budget_exhausted": self.max_characters - read.characters < MIN_VISIBLE_CHARACTERS,
            },
        )
        if visible < MIN_VISIBLE_CHARACTERS:
            message = f"the document has {visible} visible characters of extractable text"
            raise DocumentHasNoTextError(message)
        return tuple(
            SourceMaterial(source=cite(document, title, unit.number), text=unit.text) for unit in read.kept
        )
