import { NOTE_TYPE, type NoteType } from '@/shared/config';

import { getClozeIndices, renderClozeAnswer, renderClozeQuestion } from './cloze';
import { safeParseTypedNote, type ImageOcclusionRegion, type TypedNote } from './note-fields';

export const FORWARD_ORDINAL = 0;
export const REVERSE_ORDINAL = 1;

export const CARD_FACE_KIND = {
  TEXT: 'text',
  TYPE_IN: 'typeIn',
  CHOICE: 'choice',
  OCCLUSION: 'occlusion',
} as const;

export type CardFaceKind = (typeof CARD_FACE_KIND)[keyof typeof CARD_FACE_KIND];

export interface TextCardFaces {
  readonly kind: typeof CARD_FACE_KIND.TEXT;
  readonly question: string;
  readonly answer: string;
  readonly hint: string | null;
}

export interface TypeInCardFaces {
  readonly kind: typeof CARD_FACE_KIND.TYPE_IN;
  readonly question: string;
  readonly answer: string;
  readonly hint: string | null;
}

export interface ChoiceCardFaces {
  readonly kind: typeof CARD_FACE_KIND.CHOICE;
  readonly question: string;
  readonly answer: string;
  readonly options: readonly string[];
  readonly hint: string | null;
}

export interface OcclusionCardFaces {
  readonly kind: typeof CARD_FACE_KIND.OCCLUSION;
  readonly imageId: string;
  readonly regions: readonly ImageOcclusionRegion[];
  readonly askedOrdinal: number;
  readonly hint: string | null;
}

export type CardFaces = TextCardFaces | TypeInCardFaces | ChoiceCardFaces | OcclusionCardFaces;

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

const toOptions = (answer: string, distractors: readonly string[]): readonly string[] =>
  [answer, ...distractors].sort((left, right) => left.localeCompare(right));

const text = (question: string, answer: string, hint: string | null): TextCardFaces => ({
  kind: CARD_FACE_KIND.TEXT,
  question,
  answer,
  hint,
});

export const getCardFaces = (note: TypedNote, templateOrdinal: number): CardFaces => {
  switch (note.noteType) {
    case NOTE_TYPE.BASIC:
    case NOTE_TYPE.BASIC_REVERSED:
    case NOTE_TYPE.BASIC_OPTIONAL_REVERSED: {
      const hint = withHint(note.fields.extra);

      return templateOrdinal === REVERSE_ORDINAL
        ? text(note.fields.back, note.fields.front, hint)
        : text(note.fields.front, note.fields.back, hint);
    }

    case NOTE_TYPE.CLOZE:
      return text(
        renderClozeQuestion(note.fields.text, templateOrdinal),
        renderClozeAnswer(note.fields.text, templateOrdinal),
        withHint(note.fields.extra),
      );

    case NOTE_TYPE.BASIC_TYPE_IN:
      return {
        kind: CARD_FACE_KIND.TYPE_IN,
        question: note.fields.front,
        answer: note.fields.back,
        hint: withHint(note.fields.extra),
      };

    case NOTE_TYPE.MULTIPLE_CHOICE:
      return {
        kind: CARD_FACE_KIND.CHOICE,
        question: note.fields.question,
        answer: note.fields.answer,
        options: toOptions(note.fields.answer, note.fields.distractors),
        hint: null,
      };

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
