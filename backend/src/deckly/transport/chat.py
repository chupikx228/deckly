from typing import Annotated, Literal, Self
from uuid import UUID

from fastapi import APIRouter, Depends, Header
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    JsonValue,
    StrictBool,
    field_validator,
    model_validator,
)

from deckly.application.chat import TakeChatTurn
from deckly.application.ports import Requester
from deckly.domain.chat import (
    ChatDeck,
    ChatMessage,
    ChatNote,
    ChatReply,
    ChatReplyKind,
    ChatRole,
    ChatText,
    ChatTurnRequest,
    RevisedNote,
    TextReplyKind,
)
from deckly.domain.exceptions import InvalidGenerationRequestError
from deckly.domain.notes.note_type import NoteType
from deckly.transport.body import ResponseBody
from deckly.transport.dependencies import take_chat_turn_use_case
from deckly.transport.generations import CLIENT_ID_HEADER, CanonicalUuid, LanguageTag, address_of
from deckly.transport.results import fields_body

HINT_FIELD = "extra"


class ChatRequestPart(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class HintedFieldsBody(ChatRequestPart):
    front: str
    back: str
    extra: str | None = None

    @field_validator("extra", mode="before")
    @classmethod
    def reject_null_extra(cls, value: object) -> object:
        return reject_null(value)


class HintedOptionalReversedFieldsBody(HintedFieldsBody):
    add_reverse: StrictBool = Field(alias="addReverse")


class ClozeRequestFieldsBody(ChatRequestPart):
    text: str
    extra: str = ""


class MultipleChoiceRequestFieldsBody(ChatRequestPart):
    question: str
    answer: str
    distractors: tuple[str, ...]


def reject_null(value: object) -> object:
    if value is None:
        message = "must not be null when present; leave the field out instead"
        raise ValueError(message)
    return value


class HintedNoteBody(ChatRequestPart):
    note_id: CanonicalUuid = Field(alias="id")
    note_type: Literal[NoteType.BASIC, NoteType.BASIC_REVERSED, NoteType.BASIC_TYPE_IN] = Field(
        alias="noteType"
    )
    fields: HintedFieldsBody

    def to_domain(self) -> ChatNote:
        fields = self.fields
        return ChatNote(
            note_id=self.note_id,
            note_type=self.note_type,
            fields={"front": fields.front, "back": fields.back},
            hint=fields.extra,
        )


class OptionalReversedNoteBody(ChatRequestPart):
    note_id: CanonicalUuid = Field(alias="id")
    note_type: Literal[NoteType.BASIC_OPTIONAL_REVERSED] = Field(alias="noteType")
    fields: HintedOptionalReversedFieldsBody

    def to_domain(self) -> ChatNote:
        fields = self.fields
        return ChatNote(
            note_id=self.note_id,
            note_type=self.note_type,
            fields={"front": fields.front, "back": fields.back, "addReverse": fields.add_reverse},
            hint=fields.extra,
        )


class ClozeNoteBody(ChatRequestPart):
    note_id: CanonicalUuid = Field(alias="id")
    note_type: Literal[NoteType.CLOZE] = Field(alias="noteType")
    fields: ClozeRequestFieldsBody

    def to_domain(self) -> ChatNote:
        return ChatNote(
            note_id=self.note_id,
            note_type=self.note_type,
            fields={"text": self.fields.text, "extra": self.fields.extra},
        )


class MultipleChoiceNoteBody(ChatRequestPart):
    note_id: CanonicalUuid = Field(alias="id")
    note_type: Literal[NoteType.MULTIPLE_CHOICE] = Field(alias="noteType")
    fields: MultipleChoiceRequestFieldsBody

    def to_domain(self) -> ChatNote:
        fields = self.fields
        return ChatNote(
            note_id=self.note_id,
            note_type=self.note_type,
            fields={
                "question": fields.question,
                "answer": fields.answer,
                "distractors": fields.distractors,
            },
        )


type ChatNoteBody = Annotated[
    HintedNoteBody | OptionalReversedNoteBody | ClozeNoteBody | MultipleChoiceNoteBody,
    Field(discriminator="note_type"),
]


class ChatMessageBody(ChatRequestPart):
    role: ChatRole
    text: str


class ChatDeckBody(ChatRequestPart):
    title: str
    language: LanguageTag


class ChatTurnRequestBody(ChatRequestPart):
    deck: ChatDeckBody
    turns: tuple[ChatMessageBody, ...]
    notes: tuple[ChatNoteBody, ...]
    editable_note_ids: tuple[CanonicalUuid, ...] | None = Field(alias="editableNoteIds", default=None)

    @field_validator("editable_note_ids", mode="before")
    @classmethod
    def reject_null_editable_ids(cls, value: object) -> object:
        return reject_null(value)

    @model_validator(mode="after")
    def require_a_valid_turn(self) -> Self:
        try:
            self.to_domain()
        except InvalidGenerationRequestError as error:
            raise ValueError(str(error)) from error
        return self

    def to_domain(self) -> ChatTurnRequest:
        return ChatTurnRequest(
            deck=ChatDeck(title=self.deck.title, language=self.deck.language),
            turns=tuple(ChatMessage(role=turn.role, text=turn.text) for turn in self.turns),
            notes=tuple(note.to_domain() for note in self.notes),
            editable_note_ids=self.editable_note_ids,
        )


class ChatTextReplyBody(ResponseBody):
    kind: TextReplyKind
    text: str


class RevisedNoteBody(ResponseBody):
    note_id: UUID = Field(alias="id")
    note_type: NoteType = Field(alias="noteType")
    fields: dict[str, JsonValue]

    @classmethod
    def from_revised(cls, note: RevisedNote) -> Self:
        fields = fields_body(note.fields).model_dump(mode="json", by_alias=True)
        hint = {} if note.hint is None else {HINT_FIELD: note.hint}
        return cls(note_id=note.note_id, note_type=note.fields.note_type, fields={**fields, **hint})


class ChatReviseReplyBody(ResponseBody):
    kind: Literal[ChatReplyKind.REVISE] = ChatReplyKind.REVISE
    notes: tuple[RevisedNoteBody, ...]
    skipped: tuple[UUID, ...] = Field(alias="skippedNoteIds")


type ChatReplyBody = ChatTextReplyBody | ChatReviseReplyBody


def reply_body(reply: ChatReply) -> ChatReplyBody:
    if isinstance(reply, ChatText):
        return ChatTextReplyBody(kind=reply.kind, text=reply.text)
    return ChatReviseReplyBody(
        notes=tuple(RevisedNoteBody.from_revised(note) for note in reply.notes),
        skipped=tuple(reply.skipped),
    )


router = APIRouter()


@router.post("/chat/turn")
async def take_chat_turn(
    body: ChatTurnRequestBody,
    client_id: Annotated[CanonicalUuid, Header(alias=CLIENT_ID_HEADER)],
    address: Annotated[str, Depends(address_of)],
    take_turn: Annotated[TakeChatTurn, Depends(take_chat_turn_use_case)],
) -> ChatReplyBody:
    reply = await take_turn(body.to_domain(), Requester(client_id=client_id, address=address))
    return reply_body(reply)
