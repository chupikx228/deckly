import type { NoteType } from '@/shared/config';

import { CARD_FACE_KIND, deriveCardOrdinals, getCardFaces } from './card-templates';
import { safeParseTypedNote } from './note-fields';

export interface NoteQuestionSource {
  readonly noteType: NoteType;
  readonly fields: Record<string, unknown>;
}

export const toQuestionPreview = (source: NoteQuestionSource | undefined): string | null => {
  if (source === undefined) {
    return null;
  }

  const note = safeParseTypedNote(source.noteType, source.fields);

  if (note === null) {
    return null;
  }

  const [ordinal] = deriveCardOrdinals(note);

  if (ordinal === undefined) {
    return null;
  }

  const faces = getCardFaces(note, ordinal);

  if (faces.kind === CARD_FACE_KIND.OCCLUSION) {
    return null;
  }

  return faces.question;
};
