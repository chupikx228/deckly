import { useCallback, useMemo } from 'react';

import { useChatMessages, useChatThread } from '@/entities/chat';
import { useGenerationJob } from '@/entities/generation';
import {
  appendChatMessage,
  startChatThreadBuild,
  stopChatThreadBuild,
  updateChatThreadDraft,
} from '@/features/chat-thread';
import { useCancelGeneration, useCreateGeneration } from '@/features/generate-deck';
import { useLocale } from '@/shared/lib';
import {
  CHAT_MESSAGE_KIND,
  CHAT_THREAD_STATUS,
  type ChatMessageRow,
  type ChatThreadRow,
  type ChatThreadStatus,
} from '@/shared/db';

import { toGenerationRequest } from './to-generation-request';
import { useJobReconciliation } from './use-job-reconciliation';

export interface ChatSession {
  readonly thread: ChatThreadRow | undefined;
  readonly messages: readonly ChatMessageRow[];
  readonly isSubmitting: boolean;
  readonly setCardCount: (cardCount: number) => void;
  readonly build: () => void;
  readonly stop: () => void;
}

const WATCHED_STATUSES: readonly ChatThreadStatus[] = [
  CHAT_THREAD_STATUS.BUILDING,
  CHAT_THREAD_STATUS.AWAITING_REVIEW,
];

export const useChatSession = (threadId: string | null): ChatSession => {
  const { data: threadRows } = useChatThread(threadId ?? '');
  const { data: messages } = useChatMessages(threadId ?? '');
  const thread = threadId === null ? undefined : threadRows[0];

  const jobId = thread?.jobId ?? null;
  const isWatchingJob =
    jobId !== null && thread !== undefined && WATCHED_STATUSES.includes(thread.status);

  const { data: job } = useGenerationJob(jobId ?? '', isWatchingJob);
  const createGeneration = useCreateGeneration();
  const cancelGeneration = useCancelGeneration(jobId ?? '');

  useJobReconciliation(thread?.id, job);

  const setCardCount = useCallback(
    (cardCount: number) => {
      if (thread === undefined) {
        return;
      }

      updateChatThreadDraft(thread.id, { ...thread.draft, cardCount });
    },
    [thread],
  );

  const locale = useLocale();

  const build = useCallback(() => {
    if (thread === undefined || createGeneration.isPending) {
      return;
    }

    const request = toGenerationRequest(thread.draft, thread.title, locale);

    if (request === null) {
      return;
    }

    createGeneration.mutate(request, {
      onSuccess: (created) => {
        if (startChatThreadBuild(thread.id, created.jobId)) {
          appendChatMessage(thread.id, { kind: CHAT_MESSAGE_KIND.JOB, jobId: created.jobId });
        }
      },
    });
  }, [createGeneration, locale, thread]);

  const stop = useCallback(() => {
    if (thread === undefined || jobId === null || cancelGeneration.isPending) {
      return;
    }

    cancelGeneration.mutate(undefined, {
      onSuccess: () => {
        stopChatThreadBuild(thread.id);
      },
    });
  }, [cancelGeneration, jobId, thread]);

  return useMemo(
    () => ({
      thread,
      messages,
      isSubmitting: createGeneration.isPending,
      setCardCount,
      build,
      stop,
    }),
    [build, createGeneration.isPending, messages, setCardCount, stop, thread],
  );
};
