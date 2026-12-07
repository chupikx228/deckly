import json

import pytest

from deckly.application.ports import GeneratedCards, ImageQuery
from deckly.domain.deck import Deck, GenerationResult
from deckly.infrastructure.llm.client import LlmReply
from deckly.infrastructure.media.client import ImageCandidate
from deckly.infrastructure.media.judging import Shortlist, ShortlistedImage
from deckly.infrastructure.moderation.moderator import NOTES_PER_CONTENT_CHECK, LlmContentModerator
from deckly.infrastructure.moderation.prompt import IMAGE_SYSTEM_PROMPT, build_image_prompt
from tests.domain.builders import basic_note
from tests.fakes import FakeLlmClient, job_id, model_reply
from tests.occlusion import diagram_image, occlusion_draft

pytestmark = pytest.mark.anyio

DECK = Deck(title="Human heart")
NOTE = basic_note(1)
FIRST = occlusion_draft(1)
SECOND = occlusion_draft(2, terms=("Cornea", "Retina"), diagram="labelled diagram of the human eye")
CARDS = GeneratedCards(
    result=GenerationResult(deck=DECK, notes=(NOTE,)),
    image_queries=(ImageQuery(client_id=NOTE.client_id, text="heart"),),
    occlusion_drafts=(FIRST, SECOND),
)


async def screen_cards(
    reply: LlmReply, cards: GeneratedCards = CARDS
) -> tuple[GeneratedCards, FakeLlmClient]:
    llm = FakeLlmClient(reply)
    screened = await LlmContentModerator(llm=llm).screen_cards(job_id(1), DECK.title, cards)
    return screened, llm


async def test_drafts_are_screened_in_the_same_call_numbered_after_the_notes() -> None:
    screened, llm = await screen_cards(
        model_reply({"deck": "allow", "notes": {"1": "allow", "2": "allow", "3": "allow"}})
    )

    (prompt,) = llm.prompts
    shown = json.loads(prompt.user)["notes"]
    assert shown["2"] == {
        "noteType": "image_occlusion",
        "fields": {"diagram": FIRST.diagram, "labels": list(FIRST.terms), "extra": ""},
        "tags": [],
    }
    assert shown["3"]["fields"]["labels"] == ["Cornea", "Retina"]
    assert screened == CARDS


async def test_blocked_or_unjudged_draft_is_dropped_and_the_rest_are_kept() -> None:
    screened, _ = await screen_cards(model_reply({"deck": "allow", "notes": {"1": "allow", "2": "block"}}))

    assert screened.result.notes == (NOTE,)
    assert screened.occlusion_drafts == ()
    assert screened.image_queries == CARDS.image_queries


async def test_blocked_note_does_not_drop_an_allowed_draft() -> None:
    screened, _ = await screen_cards(
        model_reply({"deck": "allow", "notes": {"1": "block", "2": "allow", "3": "allow"}})
    )

    assert screened.result.notes == ()
    assert screened.occlusion_drafts == (FIRST, SECOND)


async def test_notes_and_drafts_are_chunked_together() -> None:
    notes = tuple(basic_note(number) for number in range(1, NOTES_PER_CONTENT_CHECK + 1))
    cards = GeneratedCards(result=GenerationResult(deck=DECK, notes=notes), occlusion_drafts=(FIRST,))
    every = {str(number): "allow" for number in range(1, NOTES_PER_CONTENT_CHECK + 1)}

    screened, llm = await screen_cards(model_reply({"deck": "allow", "notes": every}), cards)

    assert len(llm.prompts) == 2
    assert json.loads(llm.prompts[1].user)["notes"]["1"]["noteType"] == "image_occlusion"
    assert screened.occlusion_drafts == (FIRST,)


def test_judge_prompt_shows_an_occlusion_draft_and_asks_for_a_labelled_diagram() -> None:
    image = diagram_image()
    candidate = ImageCandidate(
        file_title="File:Heart diagram-en.svg",
        mime="image/svg+xml",
        thumbnail_url=image.url,
        thumbnail_width=960,
        thumbnail_height=756,
        license_code="cc-by-sa-3.0",
        attribution_required="true",
        restrictions="",
        description="Diagram of the human heart",
    )
    shortlist = Shortlist(
        note=FIRST, picture=FIRST.diagram, images=(ShortlistedImage(candidate=candidate, media=image),)
    )

    prompt = build_image_prompt(DECK, (shortlist,))

    shown = json.loads(prompt.user)["notes"]["1"]
    assert shown["note"]["noteType"] == "image_occlusion"
    assert shown["note"]["fields"]["labels"] == list(FIRST.terms)
    assert "labelled diagram" in IMAGE_SYSTEM_PROMPT
    assert prompt.system == IMAGE_SYSTEM_PROMPT
