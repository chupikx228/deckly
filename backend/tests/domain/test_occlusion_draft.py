from dataclasses import replace
from uuid import UUID

import pytest

from deckly.domain.exceptions import InvalidNoteError, MissingSourceError
from deckly.domain.notes.image_occlusion import (
    MAX_DIAGRAM_LENGTH,
    MAX_LABEL_LENGTH,
    MAX_OCCLUSION_TERMS,
    MIN_OCCLUSION_TERMS,
    OcclusionRegion,
)
from tests.occlusion import occlusion_draft

DRAFT = occlusion_draft()


def terms(count: int) -> tuple[str, ...]:
    return tuple(f"Term {number}" for number in range(count))


@pytest.mark.parametrize("count", [MIN_OCCLUSION_TERMS, MAX_OCCLUSION_TERMS])
def test_term_count_at_either_bound_is_accepted(count: int) -> None:
    assert len(replace(DRAFT, terms=terms(count)).terms) == count


@pytest.mark.parametrize("count", [0, MIN_OCCLUSION_TERMS - 1, MAX_OCCLUSION_TERMS + 1])
def test_term_count_outside_the_bounds_is_rejected(count: int) -> None:
    with pytest.raises(InvalidNoteError, match="terms"):
        replace(DRAFT, terms=terms(count))


@pytest.mark.parametrize(
    "repeated",
    [("Aorta", "Aorta"), ("Aorta", "aorta"), ("Aorta", " AORTA "), ("Café", "Café")],
    ids=["exact", "case", "case and spaces", "accent encoding"],
)
def test_terms_that_compare_equal_are_rejected(repeated: tuple[str, str]) -> None:
    with pytest.raises(InvalidNoteError, match="different"):
        replace(DRAFT, terms=repeated)


@pytest.mark.parametrize("blank", ["", "   ", "\u200b"], ids=["empty", "spaces", "zero-width space"])
def test_blank_term_is_rejected(blank: str) -> None:
    with pytest.raises(InvalidNoteError, match="term"):
        replace(DRAFT, terms=("Aorta", blank))


def test_term_at_the_length_limit_is_accepted_and_one_longer_is_rejected() -> None:
    assert replace(DRAFT, terms=("Aorta", "a" * MAX_LABEL_LENGTH)).terms[1] == "a" * MAX_LABEL_LENGTH
    with pytest.raises(InvalidNoteError, match="exceeds"):
        replace(DRAFT, terms=("Aorta", "a" * (MAX_LABEL_LENGTH + 1)))


def test_diagram_at_the_length_limit_is_accepted_and_one_longer_is_rejected() -> None:
    assert replace(DRAFT, diagram="d" * MAX_DIAGRAM_LENGTH).diagram == "d" * MAX_DIAGRAM_LENGTH
    with pytest.raises(InvalidNoteError, match="diagram"):
        replace(DRAFT, diagram="d" * (MAX_DIAGRAM_LENGTH + 1))


def test_blank_diagram_is_rejected() -> None:
    with pytest.raises(InvalidNoteError, match="diagram"):
        replace(DRAFT, diagram=" ")


def test_blank_language_is_rejected() -> None:
    with pytest.raises(InvalidNoteError, match="language"):
        replace(DRAFT, language=" ")


def test_draft_without_a_source_is_rejected() -> None:
    with pytest.raises(MissingSourceError):
        replace(DRAFT, sources=())


def test_client_id_must_be_a_version_4_uuid() -> None:
    with pytest.raises(InvalidNoteError, match="UUID v4"):
        replace(DRAFT, client_id=UUID(int=1, version=1))


def test_two_drafts_that_ask_the_same_terms_in_another_order_are_duplicates() -> None:
    reordered = replace(DRAFT, terms=tuple(reversed(DRAFT.terms)), diagram=DRAFT.diagram.upper())

    assert reordered.duplicate_key == DRAFT.duplicate_key
    assert replace(DRAFT, terms=("Aorta", "Pulmonary artery")).duplicate_key != DRAFT.duplicate_key


def test_region_label_is_optional_but_never_blank_or_too_long() -> None:
    assert OcclusionRegion(ordinal=1, x=0, y=0, width=0.1, height=0.1).label is None
    assert OcclusionRegion(ordinal=1, x=0, y=0, width=0.1, height=0.1, label="Aorta").label == "Aorta"
    with pytest.raises(InvalidNoteError, match="label"):
        OcclusionRegion(ordinal=1, x=0, y=0, width=0.1, height=0.1, label=" ")
    with pytest.raises(InvalidNoteError, match="exceeds"):
        OcclusionRegion(ordinal=1, x=0, y=0, width=0.1, height=0.1, label="a" * (MAX_LABEL_LENGTH + 1))
