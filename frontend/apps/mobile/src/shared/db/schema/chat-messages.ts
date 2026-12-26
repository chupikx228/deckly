import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

import type { GenerationSource } from '@/shared/config';

import { chatThreads } from './chat-threads';

export const CHAT_MESSAGE_KIND = {
  USER_TEXT: 'user_text',
  ASSISTANT_NOTICE: 'assistant_notice',
  ATTACHMENT: 'attachment',
  PLAN: 'plan',
  JOB: 'job',
} as const;

export type ChatMessageKind = (typeof CHAT_MESSAGE_KIND)[keyof typeof CHAT_MESSAGE_KIND];

export const CHAT_NOTICE = {
  PLAN_INTRO: 'plan_intro',
} as const;

export type ChatNotice = (typeof CHAT_NOTICE)[keyof typeof CHAT_NOTICE];

export interface UserTextBody {
  readonly kind: typeof CHAT_MESSAGE_KIND.USER_TEXT;
  readonly text: string;
}

export interface AssistantNoticeBody {
  readonly kind: typeof CHAT_MESSAGE_KIND.ASSISTANT_NOTICE;
  readonly notice: ChatNotice;
}

export interface AttachmentBody {
  readonly kind: typeof CHAT_MESSAGE_KIND.ATTACHMENT;
  readonly sourceKind: GenerationSource;
  readonly documentId: string;
  readonly filename: string;
}

export interface PlanBody {
  readonly kind: typeof CHAT_MESSAGE_KIND.PLAN;
}

export interface JobBody {
  readonly kind: typeof CHAT_MESSAGE_KIND.JOB;
  readonly jobId: string;
}

export type ChatMessageBody =
  UserTextBody | AssistantNoticeBody | AttachmentBody | PlanBody | JobBody;

export const chatMessages = sqliteTable(
  'chat_messages',
  {
    id: text('id').primaryKey(),
    threadId: text('thread_id')
      .notNull()
      .references(() => chatThreads.id, { onDelete: 'cascade' }),
    body: text('body', { mode: 'json' }).$type<ChatMessageBody>().notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [index('chat_messages_thread_id_idx').on(table.threadId)],
);

export type ChatMessageRow = typeof chatMessages.$inferSelect;
export type ChatMessageInsert = typeof chatMessages.$inferInsert;
