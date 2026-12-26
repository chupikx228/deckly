import type { ChatThreadListItem } from '@/entities/chat';

export const threadByDeck = (
  threads: readonly ChatThreadListItem[],
): ReadonlyMap<string, string> => {
  const byDeck = new Map<string, string>();

  for (const thread of threads) {
    if (thread.deckId !== null && !byDeck.has(thread.deckId)) {
      byDeck.set(thread.deckId, thread.id);
    }
  }

  return byDeck;
};
