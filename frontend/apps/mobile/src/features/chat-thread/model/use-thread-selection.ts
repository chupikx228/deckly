import { useEffect, useMemo } from 'react';

import { useChatThreads } from '@/entities/chat';
import { CHAT_THREAD_STATUS } from '@/shared/db';

import { useThreadSelectionStore } from './thread-selection-store';

export interface ThreadSelection {
  readonly threadId: string | null;
  readonly hasThreads: boolean;
  readonly selectThread: (threadId: string) => void;
  readonly startNewChat: () => void;
}

export const useThreadSelection = (requestedThreadId?: string): ThreadSelection => {
  const chosenId = useThreadSelectionStore((state) => state.chosenId);
  const hasChosen = useThreadSelectionStore((state) => state.hasChosen);
  const selectThread = useThreadSelectionStore((state) => state.selectThread);
  const startNewChat = useThreadSelectionStore((state) => state.startNewChat);
  const { data: threads } = useChatThreads();

  const fallbackId = useMemo(() => {
    const open = threads.find((thread) => thread.status !== CHAT_THREAD_STATUS.READY);

    return open === undefined ? null : open.id;
  }, [threads]);

  useEffect(() => {
    if (requestedThreadId !== undefined) {
      selectThread(requestedThreadId);
    }
  }, [requestedThreadId, selectThread]);

  return useMemo(
    () => ({
      threadId: hasChosen ? chosenId : fallbackId,
      hasThreads: threads.length > 0,
      selectThread,
      startNewChat,
    }),
    [chosenId, fallbackId, hasChosen, selectThread, startNewChat, threads.length],
  );
};
