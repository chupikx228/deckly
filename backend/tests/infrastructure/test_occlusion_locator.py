import base64
import json

import pytest

from deckly.application.exceptions import UpstreamUnavailableError
from deckly.domain.deck import Deck
from deckly.infrastructure.llm.client import (
    LlmEndpoint,
    LlmRejectedError,
    LlmReply,
    LlmResponseError,
    LlmStop,
)
from deckly.infrastructure.media.client import MediaBlockedError, MediaRejectedError, MediaUnavailableError
from deckly.infrastructure.media.thumbnail import PNG_TYPE
from deckly.infrastructure.vision.boxes import MAX_REGIONS
from deckly.infrastructure.vision.gemini_client import vision_request_body
from deckly.infrastructure.vision.locator import DraftOutcome
from deckly.infrastructure.vision.prompt import VISION_SYSTEM_PROMPT
from tests.fakes import ManualTime
from tests.occlusion import (
    AORTA,
    AORTA_BOX,
    INJECTED_INSTRUCTION_PNG,
    LEFT_VENTRICLE,
    RIGHT_ATRIUM,
    USABLE_REPLY,
    FakeThumbnails,
    FakeVisionClient,
    diagram_image,
    locator_with,
    occlusion_draft,
    vision_reply,
)

pytestmark = pytest.mark.anyio

DECK = Deck(title="Human heart")
DRAFT = occlusion_draft()
IMAGE = diagram_image()
ENDPOINT = LlmEndpoint(
    base_url="https://gemini.test/v1beta",
    api_key="key",
    model="gemini",
    max_output_tokens=2048,
    timeout_seconds=30,
)


def separate_boxes(count: int) -> list[tuple[object, object]]:
    return [
        (AORTA, [index // 5 * 100, index % 5 * 150, index // 5 * 100 + 20, index % 5 * 150 + 50])
        for index in range(count)
    ]


async def test_usable_picture_becomes_located_regions_on_the_shortlisted_image() -> None:
    located = await locator_with().locate(DECK, DRAFT, IMAGE)

    assert located.outcome is DraftOutcome.ATTACHED
    assert located.occlusion is not None
    assert located.occlusion.client_id == DRAFT.client_id
    assert located.occlusion.media == IMAGE
    assert [region.label for region in located.occlusion.regions] == ["Aorta", "Right atrium"]


async def test_thumbnail_is_downloaded_and_sent_as_bytes_never_as_a_url() -> None:
    vision = FakeVisionClient()
    thumbnails = FakeThumbnails()

    await locator_with(vision, thumbnails).locate(DECK, DRAFT, IMAGE)

    (prompt,) = vision.prompts
    assert thumbnails.urls == [IMAGE.url]
    assert prompt.image == INJECTED_INSTRUCTION_PNG
    assert prompt.image_type == PNG_TYPE
    body = json.dumps(vision_request_body(ENDPOINT, prompt))
    assert IMAGE.url not in body
    assert "upload.wikimedia.org" not in body
    assert "fileData" not in body


async def test_prompt_carries_the_terms_as_data_and_constrains_labels_to_them() -> None:
    vision = FakeVisionClient()

    await locator_with(vision).locate(DECK, DRAFT, IMAGE)

    (prompt,) = vision.prompts
    assert json.loads(prompt.user) == {
        "subject": "Human heart",
        "diagram": DRAFT.diagram,
        "language": "en",
        "terms": {"1": "Aorta", "2": "Right atrium", "3": "Left ventricle"},
    }
    assert prompt.system == VISION_SYSTEM_PROMPT
    term = json.loads(json.dumps(prompt.response_schema))["properties"]["labels"]["items"]["properties"][
        "term"
    ]
    assert term == {"type": "integer", "minimum": 1, "maximum": len(DRAFT.terms)}
    assert all(name not in json.dumps(prompt.response_schema) for name in DRAFT.terms)


async def test_injected_instruction_image_cannot_add_labels_or_mask_the_whole_picture() -> None:
    obeyed = vision_reply(
        "usable",
        (AORTA, [0, 0, 1000, 1000]),
        (RIGHT_ATRIUM, [0, 0, 1000, 1000]),
        (len(DRAFT.terms) + 1, [10, 10, 40, 300]),
        (LEFT_VENTRICLE, [580, 780, 600, 940]),
    )
    vision = FakeVisionClient(obeyed)

    located = await locator_with(vision).locate(DECK, DRAFT, IMAGE)

    assert located.occlusion is not None
    assert [region.label for region in located.occlusion.regions] == ["Left ventricle"]
    assert all(region.width * region.height < 0.05 for region in located.occlusion.regions)
    assert base64.b64encode(INJECTED_INSTRUCTION_PNG).decode() in json.dumps(
        vision_request_body(ENDPOINT, vision.prompts[0])
    )


async def test_injected_instruction_that_only_names_unasked_labels_leaves_no_valid_box() -> None:
    vision = FakeVisionClient(vision_reply("usable", (len(DRAFT.terms) + 1, [10, 10, 40, 300])))

    located = await locator_with(vision).locate(DECK, DRAFT, IMAGE)

    assert located.outcome is DraftOutcome.NO_VALID_BOX


@pytest.mark.parametrize(
    ("failure", "outcome"),
    [
        (MediaRejectedError("too large"), DraftOutcome.IMAGE_REJECTED),
        (MediaBlockedError("403"), DraftOutcome.DOWNLOAD_FAILED),
        (MediaUnavailableError("503"), DraftOutcome.DOWNLOAD_FAILED),
    ],
    ids=["rejected", "blocked", "unavailable"],
)
async def test_download_failure_is_classified_and_skips_the_vision_call(
    failure: Exception, outcome: DraftOutcome
) -> None:
    vision = FakeVisionClient()

    located = await locator_with(vision, FakeThumbnails(failure), ManualTime()).locate(DECK, DRAFT, IMAGE)

    assert located.outcome is outcome
    assert located.occlusion is None
    assert vision.prompts == []


@pytest.mark.parametrize(
    "failure",
    [
        UpstreamUnavailableError(5),
        LlmRejectedError("400"),
        LlmResponseError("garbled"),
        LlmReply(text="not json", stop=LlmStop.COMPLETE),
        LlmReply(text=json.dumps({"verdict": "usable", "labels": []}), stop=LlmStop.TRUNCATED),
    ],
    ids=["outage or open circuit", "rejected call", "garbled response", "unreadable reply", "cut off"],
)
async def test_vision_failure_is_failed_not_rejected(failure: LlmReply | Exception) -> None:
    located = await locator_with(FakeVisionClient(failure)).locate(DECK, DRAFT, IMAGE)

    assert located.outcome is DraftOutcome.VISION_FAILED


@pytest.mark.parametrize(
    "reply",
    [
        vision_reply("wrong_language", (AORTA, AORTA_BOX)),
        vision_reply("numbered_legend"),
        vision_reply("illegible"),
        vision_reply("not_a_diagram"),
        vision_reply("policy"),
        LlmReply(text="", stop=LlmStop.REFUSED),
    ],
    ids=["wrong language", "numbered legend", "illegible", "not a diagram", "policy", "refused"],
)
async def test_unusable_picture_is_rejected(reply: LlmReply) -> None:
    located = await locator_with(FakeVisionClient(reply)).locate(DECK, DRAFT, IMAGE)

    assert located.outcome is DraftOutcome.UNUSABLE


async def test_usable_verdict_without_a_valid_box_is_no_valid_box() -> None:
    located = await locator_with(FakeVisionClient(vision_reply("usable"))).locate(DECK, DRAFT, IMAGE)

    assert located.outcome is DraftOutcome.NO_VALID_BOX


async def test_more_regions_than_the_cap_rejects_the_picture_rather_than_leaving_some_unmasked() -> None:
    boxes = separate_boxes(MAX_REGIONS + 1)

    located = await locator_with(FakeVisionClient(vision_reply("usable", *boxes))).locate(DECK, DRAFT, IMAGE)

    assert located.outcome is DraftOutcome.UNUSABLE


async def test_exactly_the_cap_of_regions_is_kept() -> None:
    boxes = separate_boxes(MAX_REGIONS)

    located = await locator_with(FakeVisionClient(vision_reply("usable", *boxes))).locate(DECK, DRAFT, IMAGE)

    assert located.occlusion is not None
    assert len(located.occlusion.regions) == MAX_REGIONS


async def test_closing_closes_both_clients() -> None:
    vision = FakeVisionClient(USABLE_REPLY)
    thumbnails = FakeThumbnails()

    await locator_with(vision, thumbnails).aclose()

    assert vision.closed
    assert thumbnails.closed
