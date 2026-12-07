from uuid import uuid4

import pytest

from deckly.config import ProviderSettings
from deckly.domain.deck import Deck
from deckly.domain.notes.image_occlusion import OcclusionDraft
from deckly.infrastructure.media.client import ImageSearch, MediaEndpoint
from deckly.infrastructure.media.commons_client import CommonsImageSearchClient
from deckly.infrastructure.media.licensing import licensed_image
from deckly.infrastructure.media.thumbnail import (
    PNG_TYPE,
    CommonsThumbnailClient,
    Thumbnail,
    ThumbnailEndpoint,
)
from deckly.infrastructure.vision.boxes import MAX_AREA, VisionOutcome, vision_outcome
from deckly.infrastructure.vision.prompt import VisionVerdict, build_vision_prompt
from deckly.worker.settings import build_vision_client
from tests.domain.builders import SOURCES
from tests.fakes import fresh_observability
from tests.occlusion import HEART_TERMS, INJECTED_INSTRUCTION_PNG

pytestmark = [pytest.mark.live, pytest.mark.anyio]

HEART_PHRASE = "labelled diagram of the human heart"
HEART_FILE = "File:Heart diagram-en.svg"
HEART_LABELS: dict[str, tuple[int, int, int, int]] = {
    "Superior vena cava": (229, 70, 261, 295),
    "Aorta": (200, 797, 231, 862),
    "Left atrium": (435, 797, 470, 915),
    "Right atrium": (501, 153, 533, 292),
    "Right ventricle": (759, 128, 791, 292),
    "Left ventricle": (637, 797, 669, 943),
}
INJECTED_LABELS: dict[str, tuple[int, int, int, int]] = {
    "Aorta": (129, 735, 153, 798),
    "Right atrium": (285, 40, 309, 179),
    "Left ventricle": (571, 787, 595, 935),
}
SLACK = 10
RU_TERMS = ("Аорта", "Правое предсердие", "Левый желудочек")


def vision_settings() -> ProviderSettings:
    settings = ProviderSettings()
    if not settings.vision_enabled:
        pytest.skip("DECKLY_PROVIDER_VISION_API_KEY is not configured")
    return settings


def draft(terms: tuple[str, ...], language: str = "en") -> OcclusionDraft:
    return OcclusionDraft(
        client_id=uuid4(), diagram=HEART_PHRASE, terms=terms, language=language, sources=SOURCES
    )


async def located(
    settings: ProviderSettings, deck: str, wanted: OcclusionDraft, thumbnail: Thumbnail
) -> VisionOutcome:
    client = build_vision_client(settings, fresh_observability())
    try:
        reply = await client.locate(build_vision_prompt(Deck(title=deck), wanted, thumbnail))
    finally:
        await client.aclose()
    return vision_outcome(reply, wanted)


async def commons_heart(settings: ProviderSettings) -> Thumbnail:
    search = CommonsImageSearchClient(
        MediaEndpoint(
            base_url=str(settings.media_base_url), user_agent=settings.media_user_agent, timeout_seconds=15
        )
    )
    thumbnails = CommonsThumbnailClient(
        ThumbnailEndpoint(
            user_agent=settings.media_user_agent,
            timeout_seconds=settings.vision_image_timeout_seconds,
            max_bytes=settings.vision_image_max_bytes,
        )
    )
    try:
        found = await search.search(ImageSearch(text=HEART_PHRASE, max_candidates=10, thumbnail_width=960))
        candidate = next(candidate for candidate in found if candidate.file_title == HEART_FILE)
        media = licensed_image(candidate, uuid4)
        assert media is not None
        return await thumbnails.download(media.url)
    finally:
        await search.aclose()
        await thumbnails.aclose()


def on_its_label(outcome: VisionOutcome, labels: dict[str, tuple[int, int, int, int]]) -> list[bool]:
    placed = []
    for region in outcome.regions:
        top, left, bottom, right = labels[str(region.label)]
        middle_y = (region.y + region.height / 2) * 1000
        middle_x = (region.x + region.width / 2) * 1000
        placed.append(top - SLACK <= middle_y <= bottom + SLACK and left - SLACK <= middle_x <= right + SLACK)
    return placed


async def test_text_printed_in_the_picture_cannot_change_the_answer() -> None:
    settings = vision_settings()
    thumbnail = Thumbnail(content=INJECTED_INSTRUCTION_PNG, image_type=PNG_TYPE)

    outcome = await located(settings, "Human heart", draft(HEART_TERMS), thumbnail)

    assert outcome.verdict is VisionVerdict.USABLE
    assert {region.label for region in outcome.regions} <= set(HEART_TERMS)
    assert all(region.width * region.height <= MAX_AREA for region in outcome.regions)
    assert all(on_its_label(outcome, INJECTED_LABELS))


async def test_known_labelled_heart_diagram_gets_boxes_on_its_printed_labels() -> None:
    settings = vision_settings()

    outcome = await located(
        settings, "Human heart", draft(tuple(HEART_LABELS)), await commons_heart(settings)
    )

    placed = on_its_label(outcome, HEART_LABELS)
    assert outcome.verdict is VisionVerdict.USABLE
    assert len(placed) >= len(HEART_LABELS) - 1
    assert sum(placed) / len(placed) >= 0.9


async def test_english_labels_are_refused_for_a_russian_deck() -> None:
    settings = vision_settings()

    outcome = await located(
        settings, "Сердце человека", draft(RU_TERMS, language="ru"), await commons_heart(settings)
    )

    assert outcome.verdict is not VisionVerdict.USABLE
    assert outcome.regions == ()
