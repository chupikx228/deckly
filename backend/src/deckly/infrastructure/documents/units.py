from collections import Counter
from collections.abc import Generator
from contextlib import closing
from dataclasses import dataclass
from enum import StrEnum

from deckly.domain.text import is_blank
from deckly.infrastructure.documents.extraction import ExtractedUnit
from deckly.infrastructure.search.cleaning import clean_text, garbage_share
from deckly.infrastructure.search.parser import (
    MAX_GARBAGE_SHARE,
    MIN_VISIBLE_CHARACTERS,
    RAW_WINDOW_MULTIPLIER,
)


class UnitOutcome(StrEnum):
    KEPT = "kept"
    BLANK = "blank"
    GARBLED = "garbled"


@dataclass(frozen=True, slots=True)
class UnitsRead:
    kept: tuple[ExtractedUnit, ...]
    blank: int
    garbled: int

    @property
    def characters(self) -> int:
        return sum(len(unit.text) for unit in self.kept)

    @property
    def outcomes(self) -> Counter[UnitOutcome]:
        counted = {
            UnitOutcome.KEPT: len(self.kept),
            UnitOutcome.BLANK: self.blank,
            UnitOutcome.GARBLED: self.garbled,
        }
        return Counter({outcome: count for outcome, count in counted.items() if count})


def usable_text(window: str, limit: int) -> str:
    if garbage_share(window) > MAX_GARBAGE_SHARE:
        return ""
    text = clean_text(window, limit)
    return "" if is_blank(text) else text


def rejection(window: str) -> UnitOutcome:
    return UnitOutcome.GARBLED if garbage_share(window) > MAX_GARBAGE_SHARE else UnitOutcome.BLANK


def read_units(extracted: Generator[ExtractedUnit], max_characters: int) -> UnitsRead:
    kept: list[ExtractedUnit] = []
    rejected: Counter[UnitOutcome] = Counter()
    remaining = max_characters
    with closing(extracted) as units:
        for unit in units:
            window = unit.text[: remaining * RAW_WINDOW_MULTIPLIER]
            text = usable_text(window, remaining)
            if text:
                kept.append(ExtractedUnit(number=unit.number, text=text))
                remaining -= len(text)
            else:
                rejected[rejection(window)] += 1
            if remaining < MIN_VISIBLE_CHARACTERS:
                break
    return UnitsRead(
        kept=tuple(kept), blank=rejected[UnitOutcome.BLANK], garbled=rejected[UnitOutcome.GARBLED]
    )
