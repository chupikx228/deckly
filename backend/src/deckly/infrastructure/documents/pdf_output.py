from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, NonNegativeInt, TypeAdapter

from deckly.infrastructure.documents.extraction import MAX_EXTRACTED_UNITS, ExtractedUnit
from deckly.infrastructure.documents.units import UnitsRead

MAX_REFUSAL_DETAIL_CHARACTERS = 200


class PdfRefusal(StrEnum):
    UNREADABLE = "unreadable"
    ENCRYPTED = "encrypted"
    TIMEOUT = "timeout"


class PdfPageText(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)

    number: Annotated[int, Field(ge=1, le=MAX_EXTRACTED_UNITS)]
    text: Annotated[str, Field(min_length=1)]


class PdfText(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)

    kind: Literal["text"] = "text"
    pages: Annotated[tuple[PdfPageText, ...], Field(max_length=MAX_EXTRACTED_UNITS)]
    blank: NonNegativeInt
    garbled: NonNegativeInt

    @classmethod
    def from_units(cls, read: UnitsRead) -> "PdfText":
        pages = tuple(PdfPageText(number=unit.number, text=unit.text) for unit in read.kept)
        return cls(pages=pages, blank=read.blank, garbled=read.garbled)

    def units(self) -> UnitsRead:
        kept = tuple(ExtractedUnit(number=page.number, text=page.text) for page in self.pages)
        return UnitsRead(kept=kept, blank=self.blank, garbled=self.garbled)


class RefusedPdf(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)

    kind: Literal["refused"] = "refused"
    refusal: PdfRefusal
    detail: Annotated[str, Field(max_length=MAX_REFUSAL_DETAIL_CHARACTERS)]


type PdfOutput = Annotated[PdfText | RefusedPdf, Field(discriminator="kind")]

PDF_OUTPUT: TypeAdapter[PdfText | RefusedPdf] = TypeAdapter(PdfOutput)
