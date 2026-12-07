import json
from dataclasses import replace
from datetime import timedelta, timezone

import pytest

from deckly.domain.deck import GenerationResult
from deckly.domain.notes.image_occlusion import ImageOcclusionFields
from deckly.domain.notes.note_type import NoteType
from deckly.domain.source import WebSource
from deckly.infrastructure.stored_result import dump_result, load_result
from tests.domain.builders import (
    DOCUMENT_SOURCE,
    FULL_RESULT,
    TRANSCRIPT_SOURCE,
    at,
    basic_note,
    note_of,
    result_with,
)

GOLDEN_RESULT = GenerationResult(
    deck=FULL_RESULT.deck,
    notes=(note_of(1, NoteType.BASIC), note_of(7, NoteType.IMAGE_OCCLUSION)),
)
SOURCES_DOCUMENT: list[dict[str, object]] = [
    {"title": "Traffic code", "url": "https://example.com/code", "retrieved_at": "2026-08-14T10:30:20Z"},
    {"title": "Traffic regulations", "url": "https://example.com/rules", "retrieved_at": None},
]
GOLDEN_DOCUMENT: dict[str, object] = {
    "deck": {
        "title": "Road signs",
        "description": "Warning and prohibitory signs",
        "tags": ["driving", "signs"],
    },
    "notes": [
        {
            "client_id": "00000000-0000-4000-8000-000000000001",
            "note_type": "basic",
            "fields": {"front": "Red triangle?", "back": "A warning sign"},
            "sources": SOURCES_DOCUMENT,
            "media": [],
            "tags": ["signs"],
        },
        {
            "client_id": "00000000-0000-4000-8000-000000000007",
            "note_type": "image_occlusion",
            "fields": {
                "image_id": "3d2c1b0a-9f8e-4d7c-8b6a-5f4e3d2c1b0a",
                "regions": [
                    {"ordinal": 1, "x": 0.1, "y": 0.1, "width": 0.2, "height": 0.2, "label": None},
                    {"ordinal": 3, "x": 0.5, "y": 0.5, "width": 0.5, "height": 0.5, "label": None},
                ],
                "extra": "",
            },
            "sources": SOURCES_DOCUMENT,
            "media": [
                {
                    "media_id": "3d2c1b0a-9f8e-4d7c-8b6a-5f4e3d2c1b0a",
                    "kind": "image",
                    "url": "https://example.com/sign.png",
                    "license": "CC-BY-4.0",
                    "alt": "Warning sign",
                    "width": 640,
                    "height": 480,
                    "attribution": None,
                },
                {
                    "media_id": "6e5d4c3b-2a19-4f8e-9d7c-6b5a4f3e2d1c",
                    "kind": "audio",
                    "url": "https://example.com/sign.mp3",
                    "license": "CC0-1.0",
                    "alt": None,
                    "width": None,
                    "height": None,
                    "attribution": None,
                },
            ],
            "tags": ["signs"],
        },
    ],
}

DECK: dict[str, object] = {"title": "Road signs", "description": None, "tags": []}
SOURCE: dict[str, object] = {
    "title": "Traffic regulations",
    "url": "https://example.com/rules",
    "retrieved_at": None,
}
BASIC_NOTE: dict[str, object] = {
    "client_id": "00000000-0000-4000-8000-000000000001",
    "note_type": "basic",
    "fields": {"front": "Red triangle?", "back": "A warning sign"},
    "sources": [SOURCE],
    "media": [],
    "tags": [],
}
ATTRIBUTION: dict[str, object] = {
    "author": "Jane Doe",
    "title": "Warning sign",
    "source_url": "https://commons.wikimedia.org/wiki/File:Warning_sign.png",
    "license_url": "https://creativecommons.org/licenses/by/4.0/",
}
UNLICENSED_IMAGE: dict[str, object] = {
    "media_id": "3d2c1b0a-9f8e-4d7c-8b6a-5f4e3d2c1b0a",
    "kind": "image",
    "url": "https://example.com/sign.png",
    "license": " ",
    "alt": "Warning sign",
    "width": None,
    "height": None,
}

BLANK_TITLE_DECK: dict[str, object] = {**DECK, "title": " "}

SUB_MINUTE_OFFSET = timezone(timedelta(hours=5, minutes=30, seconds=15))


def with_notes(*notes: dict[str, object]) -> dict[str, object]:
    return {"deck": DECK, "notes": list(notes)}


def test_stored_format_is_pinned() -> None:
    assert dump_result(GOLDEN_RESULT) == GOLDEN_DOCUMENT


def test_pinned_document_loads_back_into_the_same_result() -> None:
    assert load_result(GOLDEN_DOCUMENT) == GOLDEN_RESULT


def test_document_stored_before_media_carried_an_attribution_still_loads() -> None:
    legacy = json.loads(json.dumps(GOLDEN_DOCUMENT))
    for note in legacy["notes"]:
        for item in note["media"]:
            del item["attribution"]

    assert load_result(legacy) == GOLDEN_RESULT


def test_document_stored_before_regions_carried_a_label_still_loads() -> None:
    legacy = json.loads(json.dumps(GOLDEN_DOCUMENT))
    for note in legacy["notes"]:
        for region in note["fields"].get("regions", []):
            del region["label"]

    assert load_result(legacy) == GOLDEN_RESULT


def test_labelled_region_survives_a_trip_through_json_text() -> None:
    document = json.loads(json.dumps(GOLDEN_DOCUMENT))
    document["notes"][1]["fields"]["regions"][0]["label"] = "Aorta"

    loaded = load_result(json.loads(json.dumps(dump_result(load_result(document)))))

    fields = loaded.notes[1].fields
    assert isinstance(fields, ImageOcclusionFields)
    assert [region.label for region in fields.regions] == ["Aorta", None]


def test_attributed_image_survives_a_trip_through_json_text() -> None:
    document = json.loads(json.dumps(GOLDEN_DOCUMENT))
    document["notes"][1]["media"][0]["attribution"] = ATTRIBUTION

    restored = load_result(json.loads(json.dumps(dump_result(load_result(document)))))

    attribution = restored.notes[1].media[0].attribution
    assert attribution is not None
    assert (attribution.author, attribution.source_url) == (
        "Jane Doe",
        "https://commons.wikimedia.org/wiki/File:Warning_sign.png",
    )


def test_retrieved_at_with_a_sub_minute_utc_offset_keeps_its_instant() -> None:
    retrieved_at = at(20).astimezone(SUB_MINUTE_OFFSET)
    source = WebSource(title="Traffic code", url="https://example.com/code", retrieved_at=retrieved_at)

    [restored] = load_result(dump_result(result_with(replace(basic_note(1), sources=(source,))))).notes

    [restored_source] = restored.sources
    assert isinstance(restored_source, WebSource)
    assert restored_source.retrieved_at == retrieved_at


@pytest.mark.parametrize(
    "result", [FULL_RESULT, result_with()], ids=["every note type", "a bare deck and no notes"]
)
def test_result_survives_a_trip_through_json_text(result: GenerationResult) -> None:
    assert load_result(json.loads(json.dumps(dump_result(result)))) == result


CORRUPT_DOCUMENTS: dict[str, object] = {
    "not an object": ["deck", "notes"],
    "no notes": {"deck": DECK},
    "an unknown top-level key": {**with_notes(BASIC_NOTE), "version": 2},
    "an unknown note key": with_notes({**BASIC_NOTE, "rating": 5}),
    "an unknown note type": with_notes({**BASIC_NOTE, "note_type": "flashcard"}),
    "fields of another note type": with_notes({**BASIC_NOTE, "fields": {"text": "{{c1::Paris}}"}}),
    "a cloze without markers": with_notes({**BASIC_NOTE, "note_type": "cloze", "fields": {"text": "Paris"}}),
    "a note without sources": with_notes({**BASIC_NOTE, "sources": []}),
    "an unlicensed image": with_notes({**BASIC_NOTE, "media": [UNLICENSED_IMAGE]}),
    "an attribution without an author": with_notes(
        {
            **BASIC_NOTE,
            "media": [
                {**UNLICENSED_IMAGE, "license": "CC-BY-4.0", "attribution": {**ATTRIBUTION, "author": " "}}
            ],
        }
    ),
    "a client id that is not a uuid": with_notes({**BASIC_NOTE, "client_id": "note-1"}),
    "duplicate client ids": with_notes(BASIC_NOTE, BASIC_NOTE),
    "a blank deck title": {"deck": BLANK_TITLE_DECK, "notes": [BASIC_NOTE]},
}


@pytest.mark.parametrize("document", CORRUPT_DOCUMENTS.values(), ids=CORRUPT_DOCUMENTS.keys())
def test_corrupt_document_is_rejected_as_a_value_error(document: object) -> None:
    with pytest.raises(ValueError, match=r".+"):
        load_result(document)


STORED_DOCUMENT_SOURCE: dict[str, object] = {
    "title": "road-signs.pptx",
    "document_id": "00000000-0000-4000-8000-0000000000d1",
    "unit": "slide",
    "number": 3,
}
MIXED_SOURCES_NOTE = replace(basic_note(1), sources=(DOCUMENT_SOURCE, *basic_note(1).sources))


def test_document_source_is_stored_as_its_own_shape_next_to_web_sources() -> None:
    stored = dump_result(result_with(MIXED_SOURCES_NOTE))

    assert stored["notes"] == [
        {
            **BASIC_NOTE,
            "fields": {"front": "front 1", "back": "back"},
            "sources": [STORED_DOCUMENT_SOURCE, SOURCE],
        }
    ]


def test_document_and_web_sources_survive_a_trip_through_json_text() -> None:
    result = result_with(MIXED_SOURCES_NOTE)

    assert load_result(json.loads(json.dumps(dump_result(result)))) == result


CORRUPT_DOCUMENT_SOURCES = {
    "page zero": {**STORED_DOCUMENT_SOURCE, "number": 0},
    "unknown unit": {**STORED_DOCUMENT_SOURCE, "unit": "chapter"},
    "id that is not a uuid v4": {
        **STORED_DOCUMENT_SOURCE,
        "document_id": "00000000-0000-1000-8000-000000000001",
    },
    "blank title": {**STORED_DOCUMENT_SOURCE, "title": " "},
    "no unit": {key: value for key, value in STORED_DOCUMENT_SOURCE.items() if key != "unit"},
}


@pytest.mark.parametrize(
    "source", list(CORRUPT_DOCUMENT_SOURCES.values()), ids=list(CORRUPT_DOCUMENT_SOURCES)
)
def test_corrupt_stored_document_source_is_rejected_as_a_value_error(source: dict[str, object]) -> None:
    with pytest.raises(ValueError, match=r".+"):
        load_result(with_notes({**BASIC_NOTE, "sources": [source]}))


STORED_TRANSCRIPT_SOURCE: dict[str, object] = {
    "title": "road-signs.m4a",
    "document_id": "00000000-0000-4000-8000-0000000000d2",
    "start_ms": 62_480,
    "end_ms": 121_900,
}
EVERY_SOURCE_NOTE = replace(
    basic_note(1), sources=(TRANSCRIPT_SOURCE, DOCUMENT_SOURCE, *basic_note(1).sources)
)


def test_transcript_source_is_stored_as_its_own_shape_beside_document_and_web_sources() -> None:
    stored = dump_result(result_with(EVERY_SOURCE_NOTE))

    assert stored["notes"] == [
        {
            **BASIC_NOTE,
            "fields": {"front": "front 1", "back": "back"},
            "sources": [STORED_TRANSCRIPT_SOURCE, STORED_DOCUMENT_SOURCE, SOURCE],
        }
    ]


def test_transcript_source_loads_back_as_a_transcript_not_as_the_document_it_shares_an_id_key_with() -> None:
    result = result_with(EVERY_SOURCE_NOTE)

    loaded = load_result(json.loads(json.dumps(dump_result(result))))

    assert loaded == result
    assert loaded.notes[0].sources[0] == TRANSCRIPT_SOURCE


CORRUPT_TRANSCRIPT_SOURCES = {
    "negative start": {**STORED_TRANSCRIPT_SOURCE, "start_ms": -1},
    "ends where it starts": {**STORED_TRANSCRIPT_SOURCE, "end_ms": 62_480},
    "no end": {key: value for key, value in STORED_TRANSCRIPT_SOURCE.items() if key != "end_ms"},
    "page number on a transcript": {**STORED_TRANSCRIPT_SOURCE, "unit": "page", "number": 1},
    "blank title": {**STORED_TRANSCRIPT_SOURCE, "title": " "},
}


@pytest.mark.parametrize(
    "source", list(CORRUPT_TRANSCRIPT_SOURCES.values()), ids=list(CORRUPT_TRANSCRIPT_SOURCES)
)
def test_corrupt_stored_transcript_source_is_rejected_as_a_value_error(source: dict[str, object]) -> None:
    with pytest.raises(ValueError, match=r".+"):
        load_result(with_notes({**BASIC_NOTE, "sources": [source]}))
