import {
  MEDIA_KIND,
  type Attribution,
  type GeneratedDeck,
  type GeneratedNote,
  type Media,
} from '@deckly/api-contract';

import { createNewCard } from '@/entities/card';
import { deriveCardOrdinals, safeParseTypedNote } from '@/entities/note';
import { DECK_SOURCE_KIND, cards, db, decks, media, notes, type MediaInsert } from '@/shared/db';
import { createId } from '@/shared/lib';

export interface ImportGeneratedDeckInput {
  readonly deck: GeneratedDeck;
  readonly notes: readonly GeneratedNote[];
  readonly jobId: string;
}

export interface ImportGeneratedDeckResult {
  readonly deckId: string;
  readonly importedNotes: number;
  readonly skippedNotes: number;
  readonly pendingMedia: readonly PendingMedia[];
}

export interface PendingMedia {
  readonly id: string;
  readonly remoteUrl: string;
}

interface AttributionColumns {
  readonly author: string | null;
  readonly title: string | null;
  readonly sourceUrl: string | null;
  readonly licenseUrl: string | null;
}

const toAttributionColumns = (attribution: Attribution | undefined): AttributionColumns =>
  attribution === undefined
    ? { author: null, title: null, sourceUrl: null, licenseUrl: null }
    : {
        author: attribution.author,
        title: attribution.title,
        sourceUrl: attribution.sourceUrl,
        licenseUrl: attribution.licenseUrl,
      };

interface MediaImport {
  readonly rows: MediaInsert[];
  readonly pending: PendingMedia[];
}

const toMediaImport = (noteId: string, items: readonly Media[], now: number): MediaImport => {
  const rows: MediaInsert[] = [];
  const pending: PendingMedia[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    if (item.kind !== MEDIA_KIND.IMAGE || seen.has(item.mediaId)) {
      continue;
    }

    seen.add(item.mediaId);

    const id = createId();

    pending.push({ id, remoteUrl: item.url });

    rows.push({
      id,
      remoteId: item.mediaId,
      noteId,
      kind: item.kind,
      localUri: null,
      remoteUrl: item.url,
      alt: item.alt ?? null,
      width: item.width ?? null,
      height: item.height ?? null,
      license: item.license,
      ...toAttributionColumns(item.attribution),
      createdAt: now,
      updatedAt: now,
    });
  }

  return { rows, pending };
};

export const importGeneratedDeck = ({
  deck,
  notes: generated,
  jobId,
}: ImportGeneratedDeckInput): ImportGeneratedDeckResult => {
  const now = Date.now();
  const deckId = createId();

  let importedNotes = 0;
  let skippedNotes = 0;

  const pendingMedia: PendingMedia[] = [];

  db.transaction((tx) => {
    tx.insert(decks)
      .values({
        id: deckId,
        title: deck.title.trim(),
        description: deck.description ?? null,
        sourceKind: DECK_SOURCE_KIND.GENERATED,
        generationJobId: jobId,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    for (const item of generated) {
      const typed = safeParseTypedNote(item.noteType, item.fields);

      if (typed === null) {
        skippedNotes += 1;
        continue;
      }

      const ordinals = deriveCardOrdinals(typed);

      if (ordinals.length === 0) {
        skippedNotes += 1;
        continue;
      }

      const noteId = createId();

      tx.insert(notes)
        .values({
          id: noteId,
          deckId,
          noteType: item.noteType,
          fields: typed.fields,
          tags: item.tags,
          sources: item.sources,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      tx.insert(cards)
        .values(
          ordinals.map((templateOrdinal) =>
            createNewCard({ noteId, deckId, templateOrdinal, now }),
          ),
        )
        .run();

      const imported = toMediaImport(noteId, item.media, now);

      if (imported.rows.length > 0) {
        tx.insert(media).values(imported.rows).run();
        pendingMedia.push(...imported.pending);
      }

      importedNotes += 1;
    }
  });

  return { deckId, importedNotes, skippedNotes, pendingMedia };
};
