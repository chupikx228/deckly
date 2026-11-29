import { eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { db, media } from '@/shared/db';

export const useNoteMedia = (noteId: string) =>
  useLiveQuery(db.select().from(media).where(eq(media.noteId, noteId)), [noteId]);
