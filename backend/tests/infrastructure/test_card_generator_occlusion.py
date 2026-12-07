import json
from dataclasses import replace

import pytest

from deckly.application.ports import GeneratedCards, SourceMaterial
from deckly.domain.generation import Difficulty, GenerationRequest
from deckly.domain.notes.note_type import NoteType
from deckly.domain.source import WebSource
from deckly.infrastructure.card_generator.generator import LlmCardGenerator
from deckly.infrastructure.card_generator.note_types import NOTE_TYPE_HANDLERS, OcclusionDraftHandler
from deckly.infrastructure.llm.client import LlmClient
from tests.domain.builders import JOB_ID
from tests.fakes import FakeLlmClient, model_reply, sequential_job_ids
from tests.logs import captured_json_logs

pytestmark = pytest.mark.anyio

MAX_DRAFTS = 2
SOURCE = WebSource(title="The heart", url="https://example.com/heart")
MATERIAL = (SourceMaterial(source=SOURCE, text="The heart has four chambers: two atria and two ventricles."),)
DECK = {"title": "The human heart", "description": "Chambers and vessels", "tags": ["anatomy"]}
OCCLUSION_FIELDS: dict[str, object] = {
    "diagram": "labelled diagram of the human heart",
    "labels": ["Aorta", "Right atrium", "Left ventricle"],
    "extra": "Blood leaves the left ventricle through the aorta.",
}
BASIC = {"noteType": "basic", "fields": {"front": "How many chambers?", "back": "Four"}, "sources": [1]}


def request(*note_types: NoteType, card_count: int = 10, language: str = "en") -> GenerationRequest:
    return GenerationRequest(
        topic="Human heart",
        language=language,
        card_count=card_count,
        difficulty=Difficulty.INTERMEDIATE,
        note_types=note_types,
        include_images=True,
        instructions=None,
    )


OCCLUSION_ONLY = request(NoteType.IMAGE_OCCLUSION)
MIXED = request(NoteType.BASIC, NoteType.IMAGE_OCCLUSION)


def occlusion(
    fields: object = OCCLUSION_FIELDS, sources: object = (1,), **extra: object
) -> dict[str, object]:
    return {
        "noteType": "image_occlusion",
        "fields": fields,
        "sources": list(sources) if isinstance(sources, tuple) else sources,
        **extra,
    }


def labelled(*labels: str, diagram: str = "labelled diagram of the human heart") -> dict[str, object]:
    return occlusion({"diagram": diagram, "labels": list(labels)})


def reply(*notes: object) -> FakeLlmClient:
    return FakeLlmClient(model_reply({"deck": DECK, "notes": list(notes)}))


async def generate(
    llm: LlmClient, job_request: GenerationRequest, handler: OcclusionDraftHandler | None = None
) -> GeneratedCards:
    ids = sequential_job_ids()
    generator = LlmCardGenerator(
        llm=llm,
        new_id=lambda: next(ids),
        handlers=NOTE_TYPE_HANDLERS,
        occlusion=OcclusionDraftHandler(max_drafts=MAX_DRAFTS) if handler is None else handler,
    )
    return await generator.generate(JOB_ID, job_request, MATERIAL)


async def test_occlusion_note_becomes_a_draft_not_a_note() -> None:
    cards = await generate(reply(occlusion(tags=["anatomy"])), OCCLUSION_ONLY)

    (draft,) = cards.occlusion_drafts
    assert cards.result.notes == ()
    assert draft.diagram == "labelled diagram of the human heart"
    assert draft.terms == ("Aorta", "Right atrium", "Left ventricle")
    assert draft.extra == "Blood leaves the left ventricle through the aorta."
    assert draft.language == "en"
    assert draft.sources == (SOURCE,)
    assert draft.tags == ("anatomy",)
    assert cards.image_queries == ()


async def test_draft_takes_the_request_language() -> None:
    cards = await generate(
        reply(labelled("Аорта", "Правое предсердие")), request(NoteType.IMAGE_OCCLUSION, language="ru")
    )

    assert cards.occlusion_drafts[0].language == "ru"


async def test_draft_whitespace_in_the_diagram_phrase_is_collapsed() -> None:
    cards = await generate(
        reply(occlusion({**OCCLUSION_FIELDS, "diagram": "  labelled \n diagram\tof the heart "})),
        OCCLUSION_ONLY,
    )

    assert cards.occlusion_drafts[0].diagram == "labelled diagram of the heart"


async def test_mixed_request_keeps_notes_and_drafts_apart() -> None:
    cards = await generate(reply(BASIC, occlusion()), MIXED)

    assert [note.note_type for note in cards.result.notes] == [NoteType.BASIC]
    assert len(cards.occlusion_drafts) == 1


async def test_drafts_count_toward_the_card_count_with_the_notes() -> None:
    basics = [
        {"noteType": "basic", "fields": {"front": f"Question {number}", "back": "Answer"}, "sources": [1]}
        for number in range(5)
    ]

    cards = await generate(
        reply(occlusion(), *basics), request(NoteType.BASIC, NoteType.IMAGE_OCCLUSION, card_count=5)
    )

    assert len(cards.occlusion_drafts) == 1
    assert len(cards.result.notes) == 4


async def test_drafts_over_the_per_job_cap_are_dropped_and_counted() -> None:
    drafts = [labelled("Aorta", f"Vessel {number}") for number in range(MAX_DRAFTS + 2)]

    with captured_json_logs() as logs:
        cards = await generate(reply(*drafts), OCCLUSION_ONLY)

    assert len(cards.occlusion_drafts) == MAX_DRAFTS
    (finished,) = logs.named("card_generation_finished")
    assert finished["dropped_notes"] == {"over_occlusion_cap": 2}


async def test_duplicate_draft_is_dropped_before_it_uses_the_cap() -> None:
    cards = await generate(
        reply(
            labelled("Aorta", "Right atrium"), labelled("right atrium", "AORTA"), labelled("Cornea", "Retina")
        ),
        OCCLUSION_ONLY,
    )

    assert [draft.terms for draft in cards.occlusion_drafts] == [
        ("Aorta", "Right atrium"),
        ("Cornea", "Retina"),
    ]


@pytest.mark.parametrize(
    ("raw", "reason"),
    [
        (occlusion({"diagram": "heart"}), "mismatched_fields"),
        (occlusion({**OCCLUSION_FIELDS, "imageId": "x"}), "mismatched_fields"),
        (occlusion({**OCCLUSION_FIELDS, "labels": "Aorta, Right atrium"}), "mismatched_fields"),
        (occlusion({**OCCLUSION_FIELDS, "labels": ["Aorta", 7]}), "mismatched_fields"),
        (occlusion("labels"), "mismatched_fields"),
        (labelled("Aorta"), "invalid_content"),
        (labelled(*(f"Part {number}" for number in range(11))), "invalid_content"),
        (labelled("Aorta", "aorta"), "invalid_content"),
        (labelled("Aorta", " "), "invalid_content"),
        (labelled("Aorta", "Right atrium", diagram=" "), "invalid_content"),
        (labelled("Aorta", "Right atrium", diagram="d" * 101), "invalid_content"),
        (occlusion(sources=[]), "missing_source"),
        (occlusion(sources=[9]), "missing_source"),
    ],
    ids=[
        "no labels",
        "unexpected field",
        "labels not a list",
        "label not a string",
        "fields not an object",
        "one label",
        "eleven labels",
        "repeated label",
        "blank label",
        "blank diagram",
        "diagram too long",
        "no source",
        "source out of range",
    ],
)
async def test_unusable_draft_is_dropped_with_its_reason(raw: dict[str, object], reason: str) -> None:
    with captured_json_logs() as logs:
        cards = await generate(reply(raw), OCCLUSION_ONLY)

    assert cards.occlusion_drafts == ()
    (finished,) = logs.named("card_generation_finished")
    assert finished["dropped_notes"] == {reason: 1}


async def test_occlusion_note_in_a_request_that_did_not_ask_for_it_is_dropped() -> None:
    cards = await generate(reply(BASIC, occlusion()), request(NoteType.BASIC))

    assert cards.occlusion_drafts == ()
    assert len(cards.result.notes) == 1


async def test_without_a_vision_provider_occlusion_is_neither_offered_nor_kept() -> None:
    llm = reply(BASIC, occlusion())
    ids = sequential_job_ids()
    generator = LlmCardGenerator(llm=llm, new_id=lambda: next(ids), handlers=NOTE_TYPE_HANDLERS)

    cards = await generator.generate(JOB_ID, MIXED, MATERIAL)

    assert cards.occlusion_drafts == ()
    assert "image_occlusion" not in llm.prompts[0].system


async def test_prompt_offers_occlusion_with_its_cap_only_when_it_is_requested() -> None:
    with_occlusion = reply(occlusion())
    without = reply(BASIC)

    await generate(with_occlusion, MIXED)
    await generate(without, request(NoteType.BASIC))

    assert f"Write at most {MAX_DRAFTS} notes of this type" in with_occlusion.prompts[0].system
    assert '"labels"' in with_occlusion.prompts[0].system
    assert "image_occlusion" in with_occlusion.prompts[0].user
    assert "image_occlusion" not in without.prompts[0].system


async def test_occlusion_only_request_without_a_vision_provider_skips_the_model() -> None:
    llm = reply(occlusion())
    ids = sequential_job_ids()
    generator = LlmCardGenerator(llm=llm, new_id=lambda: next(ids), handlers=NOTE_TYPE_HANDLERS)

    cards = await generator.generate(JOB_ID, OCCLUSION_ONLY, MATERIAL)

    assert cards.is_empty
    assert llm.prompts == []


async def test_draft_json_never_reaches_the_note_list_even_with_image_keys() -> None:
    cards = await generate(reply(occlusion(image="stop sign")), OCCLUSION_ONLY)

    assert cards.image_queries == ()
    assert json.dumps([draft.diagram for draft in cards.occlusion_drafts]) == json.dumps(
        ["labelled diagram of the human heart"]
    )
    assert replace(cards.occlusion_drafts[0], extra="") != cards.occlusion_drafts[0]
