import json
import math
from itertools import product

import pytest

from deckly.domain.notes.image_occlusion import OcclusionRegion
from deckly.infrastructure.llm.client import LlmReply, LlmStop
from deckly.infrastructure.vision.boxes import (
    MAX_AREA,
    MIN_SIDE,
    PADDING,
    UnreadableVisionReplyError,
    fitted_length,
    vision_outcome,
)
from deckly.infrastructure.vision.prompt import VisionVerdict
from tests.occlusion import (
    AORTA,
    AORTA_BOX,
    HEART_TERMS,
    LEFT_VENTRICLE,
    RIGHT_ATRIUM,
    RIGHT_ATRIUM_BOX,
    occlusion_draft,
    vision_reply,
)

DRAFT = occlusion_draft()
SIDES = (4, 7, 13, 101, 333, 997)
MIN_CHECKED_BOXES = 2000


def regions(*labels: tuple[object, object]) -> tuple[OcclusionRegion, ...]:
    return vision_outcome(vision_reply("usable", *labels), DRAFT).regions


def test_box_is_converted_from_thousandths_and_padded() -> None:
    (region,) = regions((AORTA, [100, 200, 150, 400]))

    assert region.x == pytest.approx(0.2 - PADDING)
    assert region.y == pytest.approx(0.1 - PADDING)
    assert region.width == pytest.approx(0.2 + 2 * PADDING)
    assert region.height == pytest.approx(0.05 + 2 * PADDING)
    assert region.label == "Aorta"


def test_padding_never_pushes_a_box_past_the_image_edges() -> None:
    (region,) = regions((AORTA, [0, 0, 1000, 150]))

    assert (region.x, region.y) == (0.0, 0.0)
    assert region.x + region.width <= 1.0
    assert region.y + region.height <= 1.0


@pytest.mark.parametrize(
    "box",
    [
        [0, 0, 10, 2000],
        [-1, 0, 50, 50],
        [0, 0, 50, 1001],
        [0, 0, 50],
        [0, 0, 50, 50, 50],
        [True, 0, 50, 50],
        ["0", 0, 50, 50],
        [0, 0, None, 50],
        [0, 0, math.nan, 50],
        [0, 0, math.inf, 50],
        "0,0,50,50",
        None,
    ],
)
def test_malformed_box_is_dropped(box: object) -> None:
    assert regions((AORTA, [100, 100, 150, 200]), (RIGHT_ATRIUM, box)) == regions(
        (AORTA, [100, 100, 150, 200])
    )


@pytest.mark.parametrize(
    "box",
    [[150, 100, 100, 200], [100, 200, 150, 100], [100, 100, 100, 200], [100, 100, 103, 200]],
    ids=["upside down", "right to left", "flat", "thinner than the minimum"],
)
def test_inverted_or_degenerate_box_is_dropped(box: list[object]) -> None:
    assert regions((AORTA, box)) == ()


def test_box_at_the_minimum_side_is_kept() -> None:
    side = math.ceil(MIN_SIDE * 1000)

    assert len(regions((AORTA, [100, 100, 100 + side, 100 + side]))) == 1


def test_box_larger_than_any_printed_label_is_dropped() -> None:
    whole_picture: list[object] = [0, 0, 1000, 1000]
    just_too_large = math.ceil(math.sqrt(MAX_AREA) * 1000) + 1

    assert regions((AORTA, whole_picture)) == ()
    assert regions((AORTA, [0, 0, just_too_large, just_too_large])) == ()
    assert len(regions((AORTA, [0, 0, 400, 400]))) == 1


def test_float_coordinates_are_accepted() -> None:
    assert len(regions((AORTA, [100.5, 200.25, 150.75, 400.0]))) == 1


@pytest.mark.parametrize(
    "term",
    [0, -1, len(HEART_TERMS) + 1, True, "1", "Aorta", 1.0, None, [1]],
    ids=[
        "zero",
        "negative",
        "past the last term",
        "boolean",
        "digit string",
        "term text",
        "float",
        "null",
        "list",
    ],
)
def test_term_that_is_not_a_listed_term_number_is_dropped(term: object) -> None:
    assert regions((term, [10, 10, 40, 300]), (AORTA, AORTA_BOX)) == regions((AORTA, AORTA_BOX))


def test_region_label_is_always_the_draft_own_term_never_text_from_the_reply() -> None:
    (region,) = regions((RIGHT_ATRIUM, RIGHT_ATRIUM_BOX))

    assert region.label == "Right atrium"


def test_entry_without_a_term_number_is_dropped() -> None:
    reply = LlmReply(
        text=json.dumps(
            {"verdict": "usable", "labels": [{"label": "Aorta", "box_2d": AORTA_BOX}, "Aorta", 3]}
        ),
        stop=LlmStop.COMPLETE,
    )

    assert vision_outcome(reply, DRAFT).regions == ()


def test_every_occurrence_of_a_repeated_label_becomes_its_own_region() -> None:
    found = regions((AORTA, [100, 100, 130, 200]), (AORTA, [800, 700, 830, 800]))

    assert [region.label for region in found] == ["Aorta", "Aorta"]
    assert len({region.ordinal for region in found}) == 2


def test_overlapping_boxes_of_the_same_label_are_merged_into_one() -> None:
    (region,) = regions((AORTA, [100, 100, 130, 200]), (AORTA, [120, 150, 150, 260]))

    assert region.x == pytest.approx(0.1 - PADDING)
    assert region.x + region.width == pytest.approx(0.26 + PADDING)


def test_merging_reaches_boxes_that_only_overlap_the_merged_result() -> None:
    found = regions(
        (AORTA, [100, 100, 130, 150]), (AORTA, [100, 300, 130, 350]), (AORTA, [100, 140, 130, 310])
    )

    assert len(found) == 1


def test_overlapping_boxes_of_different_labels_are_kept_apart() -> None:
    found = regions((AORTA, [100, 100, 130, 200]), (RIGHT_ATRIUM, [110, 150, 140, 250]))

    assert sorted(region.label or "" for region in found) == ["Aorta", "Right atrium"]


def test_regions_are_numbered_in_reading_order_from_one() -> None:
    found = regions(
        (LEFT_VENTRICLE, [700, 100, 730, 200]),
        (AORTA, [100, 600, 130, 700]),
        (RIGHT_ATRIUM, [100, 100, 130, 200]),
    )

    assert [(region.ordinal, region.label) for region in found] == [
        (1, "Right atrium"),
        (2, "Aorta"),
        (3, "Left ventricle"),
    ]


def test_every_box_on_a_coarse_grid_builds_valid_regions() -> None:
    checked = 0
    for top, left, height, width in product(range(0, 1000, 47), range(0, 1000, 53), SIDES, SIDES):
        box: list[object] = [top, left, min(1000, top + height), min(1000, left + width)]
        for region in regions((AORTA, box)):
            checked += 1
            assert region.x + region.width <= 1.0
            assert region.y + region.height <= 1.0
            assert region.width > 0
            assert region.height > 0
    assert checked > MIN_CHECKED_BOXES


@pytest.mark.parametrize("start", [0.0, 0.1, 0.3, 0.7, 0.9999, 1 / 3, 2 / 3])
def test_fitted_length_keeps_the_far_edge_inside_the_image(start: float) -> None:
    length = fitted_length(start, 1.0)

    assert start + length <= 1.0
    assert length == pytest.approx(1.0 - start)


@pytest.mark.parametrize(
    "verdict",
    [
        VisionVerdict.ILLEGIBLE,
        VisionVerdict.NUMBERED_LEGEND,
        VisionVerdict.WRONG_LANGUAGE,
        VisionVerdict.POLICY,
    ],
)
def test_unusable_verdict_yields_no_regions_even_with_boxes(verdict: VisionVerdict) -> None:
    outcome = vision_outcome(vision_reply(str(verdict), (AORTA, AORTA_BOX)), DRAFT)

    assert outcome.verdict is verdict
    assert outcome.regions == ()


def test_refused_reply_counts_as_a_policy_rejection() -> None:
    outcome = vision_outcome(LlmReply(text="", stop=LlmStop.REFUSED), DRAFT)

    assert outcome.verdict is VisionVerdict.POLICY


@pytest.mark.parametrize(
    "reply",
    [
        LlmReply(text=json.dumps({"verdict": "usable", "labels": []}), stop=LlmStop.TRUNCATED),
        LlmReply(text="the image shows a heart", stop=LlmStop.COMPLETE),
        LlmReply(text="[]", stop=LlmStop.COMPLETE),
        LlmReply(text=json.dumps({"labels": []}), stop=LlmStop.COMPLETE),
        LlmReply(text=json.dumps({"verdict": "great", "labels": []}), stop=LlmStop.COMPLETE),
        LlmReply(text=json.dumps({"verdict": "usable"}), stop=LlmStop.COMPLETE),
        LlmReply(
            text=json.dumps({"verdict": "usable", "labels": {"Aorta": AORTA_BOX}}), stop=LlmStop.COMPLETE
        ),
        LlmReply(text='{"verdict": "usable", "verdict": "policy", "labels": []}', stop=LlmStop.COMPLETE),
    ],
    ids=[
        "truncated",
        "prose",
        "not an object",
        "no verdict",
        "unknown verdict",
        "no labels",
        "labels not a list",
        "conflicting duplicate verdict",
    ],
)
def test_unreadable_reply_is_an_error_not_a_rejection(reply: LlmReply) -> None:
    with pytest.raises(UnreadableVisionReplyError):
        vision_outcome(reply, DRAFT)
