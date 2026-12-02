import { eq } from 'drizzle-orm';
import { File } from 'expo-file-system';

import { db, media, notes } from '@/shared/db';

const removeFiles = (uris: readonly (string | null)[]): number => {
  let removed = 0;

  for (const uri of uris) {
    if (uri === null || uri.trim().length === 0) {
      continue;
    }

    try {
      const file = new File(uri);

      if (file.exists) {
        file.delete();
        removed += 1;
      }
    } catch {
      continue;
    }
  }

  return removed;
};

export const deleteNoteMediaFiles = (noteId: string): number =>
  removeFiles(
    db
      .select({ localUri: media.localUri })
      .from(media)
      .where(eq(media.noteId, noteId))
      .all()
      .map((row) => row.localUri),
  );

export const deleteDeckMediaFiles = (deckId: string): number =>
  removeFiles(
    db
      .select({ localUri: media.localUri })
      .from(media)
      .innerJoin(notes, eq(media.noteId, notes.id))
      .where(eq(notes.deckId, deckId))
      .all()
      .map((row) => row.localUri),
  );
