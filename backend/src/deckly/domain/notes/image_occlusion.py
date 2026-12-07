import math
from collections.abc import Hashable
from dataclasses import dataclass
from typing import ClassVar
from uuid import UUID

from deckly.domain.exceptions import InvalidNoteError, MissingSourceError
from deckly.domain.notes.fields import NoteFields, require_text
from deckly.domain.notes.note_type import NoteType
from deckly.domain.source import Source
from deckly.domain.text import is_uuid_v4, normalise_for_comparison, utf16_length

MIN_ORDINAL = 1
MAX_LABEL_LENGTH = 100
MAX_DIAGRAM_LENGTH = 100
MIN_OCCLUSION_TERMS = 2
MAX_OCCLUSION_TERMS = 10


def require_label(value: str, field: str) -> None:
    require_text(value, field)
    if utf16_length(value) > MAX_LABEL_LENGTH:
        message = f"{field} exceeds {MAX_LABEL_LENGTH} characters"
        raise InvalidNoteError(message)


@dataclass(frozen=True, slots=True)
class OcclusionRegion:
    ordinal: int
    x: float
    y: float
    width: float
    height: float
    label: str | None = None

    def __post_init__(self) -> None:
        if self.ordinal < MIN_ORDINAL:
            message = f"region ordinal must be at least {MIN_ORDINAL}, got {self.ordinal}"
            raise InvalidNoteError(message)
        for name, value in (("x", self.x), ("y", self.y), ("width", self.width), ("height", self.height)):
            if not (math.isfinite(value) and 0.0 <= value <= 1.0):
                message = f"region {name} must be normalised to 0-1, got {value}"
                raise InvalidNoteError(message)
        if self.width == 0.0 or self.height == 0.0:
            message = f"region must have a non-zero width and height, got {self.width} x {self.height}"
            raise InvalidNoteError(message)
        if self.x + self.width > 1.0 or self.y + self.height > 1.0:
            message = "region must lie entirely within the image"
            raise InvalidNoteError(message)
        if self.label is not None:
            require_label(self.label, "region label")


@dataclass(frozen=True, slots=True)
class ImageOcclusionFields(NoteFields):
    note_type: ClassVar[NoteType] = NoteType.IMAGE_OCCLUSION

    image_id: str
    regions: tuple[OcclusionRegion, ...]
    extra: str = ""

    def __post_init__(self) -> None:
        require_text(self.image_id, "imageId")
        if not self.regions:
            message = "image occlusion needs at least one region"
            raise InvalidNoteError(message)
        ordinals = [region.ordinal for region in self.regions]
        if len(set(ordinals)) != len(ordinals):
            message = f"region ordinals must be unique, got {sorted(ordinals)}"
            raise InvalidNoteError(message)

    @property
    def referenced_image_ids(self) -> frozenset[str]:
        return frozenset({self.image_id})


@dataclass(frozen=True, slots=True)
class OcclusionDraft:
    client_id: UUID
    diagram: str
    terms: tuple[str, ...]
    language: str
    sources: tuple[Source, ...]
    extra: str = ""
    tags: tuple[str, ...] = ()

    def __post_init__(self) -> None:
        if not is_uuid_v4(self.client_id):
            message = f"clientId {self.client_id} is not a UUID v4"
            raise InvalidNoteError(message)
        require_text(self.diagram, "diagram")
        if utf16_length(self.diagram) > MAX_DIAGRAM_LENGTH:
            message = f"diagram exceeds {MAX_DIAGRAM_LENGTH} characters"
            raise InvalidNoteError(message)
        require_text(self.language, "language")
        if not MIN_OCCLUSION_TERMS <= len(self.terms) <= MAX_OCCLUSION_TERMS:
            message = f"an occlusion draft needs {MIN_OCCLUSION_TERMS} to {MAX_OCCLUSION_TERMS} terms"
            raise InvalidNoteError(message)
        for term in self.terms:
            require_label(term, "term")
        if len({normalise_for_comparison(term) for term in self.terms}) != len(self.terms):
            message = "occlusion draft terms must be different from each other"
            raise InvalidNoteError(message)
        if not self.sources:
            message = f"occlusion draft {self.client_id} carries no source"
            raise MissingSourceError(message)

    @property
    def duplicate_key(self) -> Hashable:
        return (
            normalise_for_comparison(self.diagram),
            frozenset(normalise_for_comparison(term) for term in self.terms),
        )
