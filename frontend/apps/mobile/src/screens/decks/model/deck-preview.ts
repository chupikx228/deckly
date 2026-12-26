import { toQuestionPreview, type NoteQuestionSource } from '@/entities/note';

export interface FirstNoteRow extends NoteQuestionSource {
  readonly deckId: string;
}

export const previewByDeck = (rows: readonly FirstNoteRow[]): Map<string, string> => {
  const previews = new Map<string, string>();

  for (const row of rows) {
    const preview = toQuestionPreview(row);

    if (preview !== null) {
      previews.set(row.deckId, preview);
    }
  }

  return previews;
};
