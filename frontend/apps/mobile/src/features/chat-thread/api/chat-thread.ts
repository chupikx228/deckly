import { and, eq, inArray } from 'drizzle-orm';

import {
  CHAT_THREAD_STATUS,
  chatMessages,
  chatThreads,
  db,
  type ChatMessageBody,
  type ChatThreadDraft,
  type ChatThreadStatus,
} from '@/shared/db';
import { createId } from '@/shared/lib';

export interface CreateChatThreadInput {
  readonly title: string;
  readonly draft: ChatThreadDraft;
  readonly status: ChatThreadStatus;
}

export const createChatThread = ({ title, draft, status }: CreateChatThreadInput): string => {
  const now = Date.now();
  const id = createId();

  db.insert(chatThreads)
    .values({ id, title: title.trim(), status, draft, createdAt: now, updatedAt: now })
    .run();

  return id;
};

export const appendChatMessage = (threadId: string, body: ChatMessageBody): string => {
  const now = Date.now();
  const id = createId();

  db.transaction((tx) => {
    tx.insert(chatMessages).values({ id, threadId, body, createdAt: now, updatedAt: now }).run();
    tx.update(chatThreads).set({ updatedAt: now }).where(eq(chatThreads.id, threadId)).run();
  });

  return id;
};

export const updateChatThreadDraft = (threadId: string, draft: ChatThreadDraft): void => {
  db.update(chatThreads)
    .set({ draft, updatedAt: Date.now() })
    .where(eq(chatThreads.id, threadId))
    .run();
};

export const renameChatThread = (threadId: string, title: string): void => {
  db.update(chatThreads)
    .set({ title: title.trim(), updatedAt: Date.now() })
    .where(eq(chatThreads.id, threadId))
    .run();
};

interface TransitionPatch {
  readonly jobId?: string | null;
  readonly deckId?: string | null;
}

const transition = (
  threadId: string,
  allowedFrom: readonly ChatThreadStatus[],
  next: ChatThreadStatus,
  patch: TransitionPatch = {},
): boolean => {
  const result = db
    .update(chatThreads)
    .set({ ...patch, status: next, updatedAt: Date.now() })
    .where(and(eq(chatThreads.id, threadId), inArray(chatThreads.status, [...allowedFrom])))
    .run();

  return result.changes > 0;
};

const BUILD_IN_FLIGHT = [CHAT_THREAD_STATUS.BUILDING, CHAT_THREAD_STATUS.AWAITING_REVIEW] as const;

const transitionByJob = (
  jobId: string,
  allowedFrom: readonly ChatThreadStatus[],
  next: ChatThreadStatus,
  patch: TransitionPatch = {},
): boolean => {
  const result = db
    .update(chatThreads)
    .set({ ...patch, status: next, updatedAt: Date.now() })
    .where(and(eq(chatThreads.jobId, jobId), inArray(chatThreads.status, [...allowedFrom])))
    .run();

  return result.changes > 0;
};

export const markChatThreadAwaiting = (threadId: string): boolean =>
  transition(
    threadId,
    [CHAT_THREAD_STATUS.DRAFT, CHAT_THREAD_STATUS.AWAITING_CONFIRMATION],
    CHAT_THREAD_STATUS.AWAITING_CONFIRMATION,
  );

export const startChatThreadBuild = (threadId: string, jobId: string): boolean =>
  transition(
    threadId,
    [
      CHAT_THREAD_STATUS.AWAITING_CONFIRMATION,
      CHAT_THREAD_STATUS.STOPPED,
      CHAT_THREAD_STATUS.FAILED,
    ],
    CHAT_THREAD_STATUS.BUILDING,
    { jobId },
  );

export const markChatThreadAwaitingReview = (threadId: string): boolean =>
  transition(threadId, [CHAT_THREAD_STATUS.BUILDING], CHAT_THREAD_STATUS.AWAITING_REVIEW);

export const stopChatThreadBuild = (threadId: string): boolean =>
  transition(threadId, [CHAT_THREAD_STATUS.BUILDING], CHAT_THREAD_STATUS.STOPPED);

export const completeChatThreadBuild = (threadId: string, deckId: string): boolean =>
  transition(threadId, BUILD_IN_FLIGHT, CHAT_THREAD_STATUS.READY, { deckId });

export const completeChatThreadBuildForJob = (jobId: string, deckId: string): boolean =>
  transitionByJob(jobId, BUILD_IN_FLIGHT, CHAT_THREAD_STATUS.READY, { deckId });

export const failChatThreadBuildForJob = (jobId: string): boolean =>
  transitionByJob(jobId, BUILD_IN_FLIGHT, CHAT_THREAD_STATUS.FAILED);

export const failChatThreadBuild = (threadId: string): boolean =>
  transition(threadId, BUILD_IN_FLIGHT, CHAT_THREAD_STATUS.FAILED);

export const deleteChatThread = (threadId: string): void => {
  db.delete(chatThreads).where(eq(chatThreads.id, threadId)).run();
};
