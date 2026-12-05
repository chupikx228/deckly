import { NOTE_TYPE, type NoteType } from '@/shared/config';

import { getClozeIndices, renderClozeAnswer, renderClozeQuestion } from './cloze';
import { safeParseTypedNote, type ImageOcclusionRegion, type TypedNote } from './note-fields';

export const FORWARD_ORDINAL = 0;
export const REVERSE_ORDINAL = 1;

export const CARD_FACE_KIND = {
  TEXT: 'text',
  OCCLUSION: 'occlusion',
} as const;

export type CardFaceKind = (typeof CARD_FACE_KIND)[keyof typeof CARD_FACE_KIND];

export interface TextCardFaces {
  readonly kind: typeof CARD_FACE_KIND.TEXT;
  readonly question: string;
  readonly answer: string;
  readonly hint: string | null;
}

export interface OcclusionCardFaces {
  readonly kind: typeof CARD_FACE_KIND.OCCLUSION;
  readonly imageId: string;
  readonly regions: readonly ImageOcclusionRegion[];
  readonly askedOrdinal: number;
  readonly hint: string | null;
}

export type CardFaces = TextCardFaces | OcclusionCardFaces;

export const deriveCardOrdinals = (note: TypedNote): number[] => {
  switch (note.noteType) {
    case NOTE_TYPE.BASIC:
    case NOTE_TYPE.BASIC_TYPE_IN:
    case NOTE_TYPE.MULTIPLE_CHOICE:
      return [FORWARD_ORDINAL];

    case NOTE_TYPE.BASIC_REVERSED:
      return [FORWARD_ORDINAL, REVERSE_ORDINAL];

    case NOTE_TYPE.BASIC_OPTIONAL_REVERSED:
      return note.fields.addReverse ? [FORWARD_ORDINAL, REVERSE_ORDINAL] : [FORWARD_ORDINAL];

    case NOTE_TYPE.CLOZE:
      return getClozeIndices(note.fields.text);

    case NOTE_TYPE.IMAGE_OCCLUSION:
      return note.fields.regions.map((region) => region.ordinal);
  }
};

const withHint = (extra: string): string | null => (extra.trim().length > 0 ? extra : null);

const text = (question: string, answer: string, hint: string | null): TextCardFaces => ({
  kind: CARD_FACE_KIND.TEXT,
  question,
  answer,
  hint,
});

export const getCardFaces = (note: TypedNote, templateOrdinal: number): CardFaces => {
  switch (note.noteType) {
    case NOTE_TYPE.BASIC:
    case NOTE_TYPE.BASIC_TYPE_IN:
    case NOTE_TYPE.BASIC_REVERSED:
    case NOTE_TYPE.BASIC_OPTIONAL_REVERSED:
      return templateOrdinal === REVERSE_ORDINAL
        ? text(note.fields.back, note.fields.front, null)
        : text(note.fields.front, note.fields.back, null);

    case NOTE_TYPE.CLOZE:
      return text(
        renderClozeQuestion(note.fields.text, templateOrdinal),
        renderClozeAnswer(note.fields.text, templateOrdinal),
        withHint(note.fields.extra),
      );

    case NOTE_TYPE.MULTIPLE_CHOICE:
      return text(note.fields.question, note.fields.answer, null);

    case NOTE_TYPE.IMAGE_OCCLUSION:
      return {
        kind: CARD_FACE_KIND.OCCLUSION,
        imageId: note.fields.imageId,
        regions: note.fields.regions,
        askedOrdinal: templateOrdinal,
        hint: withHint(note.fields.extra),
      };
  }
};

export const countNoteCards = (noteType: NoteType, fields: unknown): number => {
  const typed = safeParseTypedNote(noteType, fields);

  return typed === null ? 0 : deriveCardOrdinals(typed).length;
};
