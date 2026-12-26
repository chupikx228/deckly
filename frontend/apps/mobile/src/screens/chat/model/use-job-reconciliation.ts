import { isTerminalJobStatus, JOB_STATUS, type GenerationJob } from '@deckly/api-contract';
import { eq } from 'drizzle-orm';
import { useEffect } from 'react';

import {
  completeChatThreadBuild,
  failChatThreadBuild,
  markChatThreadAwaitingReview,
  stopChatThreadBuild,
} from '@/features/chat-thread';
import { db, decks } from '@/shared/db';

const findDeckIdForJob = (jobId: string): string | null => {
  const [row] = db
    .select({ id: decks.id })
    .from(decks)
    .where(eq(decks.generationJobId, jobId))
    .limit(1)
    .all();

  return row === undefined ? null : row.id;
};

export const useJobReconciliation = (
  threadId: string | undefined,
  job: GenerationJob | undefined,
): void => {
  useEffect(() => {
    if (threadId === undefined || job === undefined || !isTerminalJobStatus(job.status)) {
      return;
    }

    if (job.status === JOB_STATUS.FAILED) {
      failChatThreadBuild(threadId);
      return;
    }

    if (job.status !== JOB_STATUS.SUCCEEDED) {
      stopChatThreadBuild(threadId);
      return;
    }

    const deckId = findDeckIdForJob(job.jobId);

    if (deckId === null) {
      markChatThreadAwaitingReview(threadId);
      return;
    }

    completeChatThreadBuild(threadId, deckId);
  }, [job, threadId]);
};
