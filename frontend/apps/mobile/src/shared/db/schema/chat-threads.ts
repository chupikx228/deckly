import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

import type { GenerationSource, NoteType } from '@/shared/config';

import { decks } from './decks';

export const CHAT_THREAD_STATUS = {
  DRAFT: 'draft',
  AWAITING_CONFIRMATION: 'awaiting_confirmation',
  BUILDING: 'building',
  AWAITING_REVIEW: 'awaiting_review',
  STOPPED: 'stopped',
  READY: 'ready',
  FAILED: 'failed',
} as const;

export type ChatThreadStatus = (typeof CHAT_THREAD_STATUS)[keyof typeof CHAT_THREAD_STATUS];

export interface ChatThreadDraft {
  readonly sourceKind: GenerationSource;
  readonly topic: string | null;
  readonly documentId: string | null;
  readonly language: string;
  readonly cardCount: number;
  readonly noteTypes: readonly NoteType[];
  readonly includeImages: boolean;
  readonly instructions: string | null;
}

export const chatThreads = sqliteTable(
  'chat_threads',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    status: text('status').$type<ChatThreadStatus>().notNull(),
    draft: text('draft', { mode: 'json' }).$type<ChatThreadDraft>().notNull(),
    jobId: text('job_id'),
    deckId: text('deck_id').references(() => decks.id, { onDelete: 'set null' }),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [index('chat_threads_updated_at_idx').on(table.updatedAt)],
);

export type ChatThreadRow = typeof chatThreads.$inferSelect;
export type ChatThreadInsert = typeof chatThreads.$inferInsert;
