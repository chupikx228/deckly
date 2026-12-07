import math
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace

from deckly.domain.notes.image_occlusion import OcclusionDraft, OcclusionRegion
from deckly.infrastructure.card_generator.untrusted import as_object
from deckly.infrastructure.llm.client import LlmReply, LlmStop
from deckly.infrastructure.moderation.moderator import decoded_reply
from deckly.infrastructure.vision.prompt import BOX_COORDINATES, BOX_SCALE, FIRST_TERM_NUMBER, VisionVerdict

PADDING = 0.005
MIN_SIDE = 0.004
MAX_AREA = 0.2
MAX_REGIONS = 30
FIRST_ORDINAL = 1


class UnreadableVisionReplyError(Exception):
    pass


@dataclass(frozen=True, slots=True)
class Box:
    label: str
    left: float
    top: float
    right: float
    bottom: float

    def overlaps(self, other: "Box") -> bool:
        return (
            self.left < other.right
            and other.left < self.right
            and self.top < other.bottom
            and other.top < self.bottom
        )

    def union(self, other: "Box") -> "Box":
        return replace(
            self,
            left=min(self.left, other.left),
            top=min(self.top, other.top),
            right=max(self.right, other.right),
            bottom=max(self.bottom, other.bottom),
        )

    def padded(self) -> "Box":
        return replace(
            self,
            left=max(0.0, self.left - PADDING),
            top=max(0.0, self.top - PADDING),
            right=min(1.0, self.right + PADDING),
            bottom=min(1.0, self.bottom + PADDING),
        )


@dataclass(frozen=True, slots=True)
class VisionOutcome:
    verdict: VisionVerdict
    regions: tuple[OcclusionRegion, ...] = ()


def coordinate(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    number = float(value)
    if not math.isfinite(number) or not 0.0 <= number <= BOX_SCALE:
        return None
    return number


def coordinates(value: object) -> tuple[float, float, float, float] | None:
    if not isinstance(value, list) or len(value) != BOX_COORDINATES:
        return None
    numbers = [coordinate(item) for item in value]
    top, left, bottom, right = numbers
    if top is None or left is None or bottom is None or right is None:
        return None
    return top, left, bottom, right


def term_numbered(value: object, draft: OcclusionDraft) -> str | None:
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    position = value - FIRST_TERM_NUMBER
    return draft.terms[position] if 0 <= position < len(draft.terms) else None


def box_of(item: object, draft: OcclusionDraft) -> Box | None:
    entry = as_object(item)
    if entry is None:
        return None
    term = term_numbered(entry.get("term"), draft)
    edges = coordinates(entry.get("box_2d"))
    if term is None or edges is None:
        return None
    top, left, bottom, right = edges
    width, height = right - left, bottom - top
    if (
        width < MIN_SIDE * BOX_SCALE
        or height < MIN_SIDE * BOX_SCALE
        or width * height > MAX_AREA * BOX_SCALE**2
    ):
        return None
    return Box(
        label=term,
        left=left / BOX_SCALE,
        top=top / BOX_SCALE,
        right=right / BOX_SCALE,
        bottom=bottom / BOX_SCALE,
    )


def overlapping(kept: Sequence[Box], box: Box) -> int | None:
    return next(
        (index for index, other in enumerate(kept) if other.label == box.label and other.overlaps(box)), None
    )


def merged(boxes: Iterable[Box]) -> tuple[Box, ...]:
    kept: list[Box] = []
    for box in boxes:
        current = box
        while (index := overlapping(kept, current)) is not None:
            current = current.union(kept.pop(index))
        kept.append(current)
    return tuple(kept)


def fitted_length(start: float, end: float) -> float:
    length = end - start
    while start + length > 1.0:
        length = math.nextafter(length, 0.0)
    return length


def regions_of(boxes: Sequence[Box]) -> tuple[OcclusionRegion, ...]:
    ordered = sorted(boxes, key=lambda box: (box.top, box.left, box.label))
    return tuple(
        OcclusionRegion(
            ordinal=ordinal,
            x=box.left,
            y=box.top,
            width=fitted_length(box.left, box.right),
            height=fitted_length(box.top, box.bottom),
            label=box.label,
        )
        for ordinal, box in enumerate(ordered, start=FIRST_ORDINAL)
    )


def verdict_of(value: object) -> VisionVerdict:
    if isinstance(value, str):
        try:
            return VisionVerdict(value)
        except ValueError:
            pass
    message = "vision reply carries no known verdict"
    raise UnreadableVisionReplyError(message)


def vision_outcome(reply: LlmReply, draft: OcclusionDraft) -> VisionOutcome:
    if reply.stop is LlmStop.REFUSED:
        return VisionOutcome(verdict=VisionVerdict.POLICY)
    if reply.stop is LlmStop.TRUNCATED:
        message = "vision reply was cut off"
        raise UnreadableVisionReplyError(message)
    document = as_object(decoded_reply(reply.text))
    if document is None:
        message = "vision reply is not a JSON object"
        raise UnreadableVisionReplyError(message)
    verdict = verdict_of(document.get("verdict"))
    labels = document.get("labels")
    if not isinstance(labels, list):
        message = "vision reply carries no list of labels"
        raise UnreadableVisionReplyError(message)
    if verdict is not VisionVerdict.USABLE:
        return VisionOutcome(verdict=verdict)
    boxes = (box_of(item, draft) for item in labels)
    padded = (box.padded() for box in boxes if box is not None)
    return VisionOutcome(verdict=verdict, regions=regions_of(merged(padded)))
