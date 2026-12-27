from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass, field
from datetime import datetime
from uuid import UUID

from deckly.application.ports import Requester
from deckly.domain.chat import (
    ChatDeck,
    ChatMessage,
    ChatNote,
    ChatRole,
    ChatTurnRequest,
    FieldValue,
)
from deckly.domain.notes.note_type import NoteType
from tests.domain.builders import client_id
from tests.fakes import ADDRESS

REQUESTER = Requester(client_id=client_id(1), address=ADDRESS)
CAPITALS = (
    ("France", "Paris"),
    ("Germany", "Berlin"),
    ("Italy", "Rome"),
    ("Spain", "Madrid"),
    ("Poland", "Warsaw"),
    ("Japan", "Tokyo"),
    ("Brazil", "Brasilia"),
    ("Canada", "Ottawa"),
    ("Egypt", "Cairo"),
    ("Kenya", "Nairobi"),
)


def user(text: str) -> ChatMessage:
    return ChatMessage(role=ChatRole.USER, text=text)


def assistant(text: str) -> ChatMessage:
    return ChatMessage(role=ChatRole.ASSISTANT, text=text)


def chat_note(
    number: int,
    note_type: NoteType = NoteType.BASIC,
    fields: Mapping[str, FieldValue] | None = None,
    hint: str | None = None,
) -> ChatNote:
    return ChatNote(
        note_id=client_id(number),
        note_type=note_type,
        fields=fields or {"front": f"Question {number}?", "back": f"Answer {number}"},
        hint=hint,
    )


def chat_request(
    *notes: ChatNote,
    text: str = "Make the first card shorter",
    editable: tuple[UUID, ...] | None = None,
) -> ChatTurnRequest:
    return ChatTurnRequest(
        deck=ChatDeck(title="Capitals", language="en"),
        turns=(user(text),),
        notes=notes or (chat_note(1), chat_note(2)),
        editable_note_ids=editable,
    )


def capital_notes() -> tuple[ChatNote, ...]:
    notes: list[ChatNote] = []
    for country, capital in CAPITALS:
        notes.append(
            chat_note(
                len(notes) + 1,
                fields={
                    "front": f"Which city is the seat of government of {country}, and why does it matter?",
                    "back": f"{capital} is the capital of {country}; the national government and most "
                    "ministries sit there, and it is the country's political centre.",
                },
                hint=f"Think of the largest airport near the government of {country}.",
            )
        )
    for country, capital in CAPITALS:
        notes.append(
            chat_note(
                len(notes) + 1,
                NoteType.CLOZE,
                {
                    "text": f"The capital of {country} is {{{{c1::{capital}}}}}, a city in "
                    f"{{{{c2::{country}}}}}.",
                    "extra": f"{capital} hosts the national parliament of {country}.",
                },
            )
        )
    for index, (country, capital) in enumerate(CAPITALS):
        distractors = tuple(CAPITALS[(index + step) % len(CAPITALS)][1] for step in (1, 2, 3))
        notes.append(
            chat_note(
                len(notes) + 1,
                NoteType.MULTIPLE_CHOICE,
                {
                    "question": f"What is the capital city of {country}?",
                    "answer": capital,
                    "distractors": distractors,
                },
            )
        )
    return tuple(notes)


type LimiterHook = Callable[[], Awaitable[None]]


@dataclass(slots=True)
class OpenChatLimiter:
    acquired: list[Requester] = field(default_factory=list)
    during: LimiterHook | None = None

    async def acquire(self, requester: Requester, now: datetime) -> None:
        del now
        self.acquired.append(requester)
        if self.during is not None:
            await self.during()
