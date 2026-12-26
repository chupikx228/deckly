import { desc, eq, sql } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { CHAT_THREAD_STATUS, cards, chatMessages, chatThreads, db, decks } from '@/shared/db';

export const useChatThreads = () =>
  useLiveQuery(db.select().from(chatThreads).orderBy(desc(chatThreads.updatedAt)));

export const useBuildingThreads = () =>
  useLiveQuery(
    db
      .select({ id: chatThreads.id, title: chatThreads.title })
      .from(chatThreads)
      .where(eq(chatThreads.status, CHAT_THREAD_STATUS.BUILDING)),
  );

export const useChatThread = (threadId: string) =>
  useLiveQuery(db.select().from(chatThreads).where(eq(chatThreads.id, threadId)).limit(1), [
    threadId,
  ]);

export const useChatMessages = (threadId: string) =>
  useLiveQuery(
    db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.threadId, threadId))
      .orderBy(chatMessages.createdAt),
    [threadId],
  );

export const useChatThreadList = () =>
  useLiveQuery(
    db
      .select({
        id: chatThreads.id,
        title: chatThreads.title,
        status: chatThreads.status,
        jobId: chatThreads.jobId,
        deckId: chatThreads.deckId,
        updatedAt: chatThreads.updatedAt,
        deckCards: sql<number>`count(${cards.id})`,
      })
      .from(chatThreads)
      .leftJoin(decks, eq(decks.id, chatThreads.deckId))
      .leftJoin(cards, eq(cards.deckId, decks.id))
      .groupBy(chatThreads.id)
      .orderBy(desc(chatThreads.updatedAt)),
  );
