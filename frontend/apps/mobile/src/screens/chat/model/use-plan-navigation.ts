import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { routes } from '@/shared/config';

export interface PlanNavigation {
  readonly openNoteTypes: () => void;
  readonly openDeckLanguage: () => void;
}

export const usePlanNavigation = (thread: { readonly id: string } | undefined): PlanNavigation => {
  const router = useRouter();
  const threadId = thread?.id;

  const openNoteTypes = useCallback(() => {
    if (threadId === undefined) {
      return;
    }

    router.push(routes.noteTypes(threadId));
  }, [router, threadId]);

  const openDeckLanguage = useCallback(() => {
    if (threadId === undefined) {
      return;
    }

    router.push(routes.deckLanguage(threadId));
  }, [router, threadId]);

  return { openNoteTypes, openDeckLanguage };
};
