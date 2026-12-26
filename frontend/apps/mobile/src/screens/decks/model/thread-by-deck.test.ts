import { describe, expect, it } from 'vitest';

import type { ChatThreadListItem } from '@/entities/chat';
import { CHAT_THREAD_STATUS } from '@/shared/db/schema';

import { threadByDeck } from './thread-by-deck';

const thread = (id: string, deckId: string | null, updatedAt: number): ChatThreadListItem => ({
  id,
  title: id,
  status: CHAT_THREAD_STATUS.READY,
  jobId: null,
  deckId,
  updatedAt,
  deckCards: 0,
});

describe('threadByDeck', () => {
  it('returns an empty map for no threads', () => {
    expect(threadByDeck([]).size).toBe(0);
  });

  it('skips a thread that has no deck yet', () => {
    expect(threadByDeck([thread('t1', null, 5)]).size).toBe(0);
  });

  it('links a deck to its thread', () => {
    expect(threadByDeck([thread('t1', 'd1', 5)]).get('d1')).toBe('t1');
  });

  it('keeps the newest thread when two point at one deck', () => {
    const threads = [thread('newer', 'd1', 20), thread('older', 'd1', 5)];

    expect(threadByDeck(threads).get('d1')).toBe('newer');
  });

  it('keeps each deck separate', () => {
    const map = threadByDeck([thread('t1', 'd1', 5), thread('t2', 'd2', 6)]);

    expect(map.get('d1')).toBe('t1');
    expect(map.get('d2')).toBe('t2');
  });
});
