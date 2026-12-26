import { describe, expect, it } from 'vitest';

import { CHAT_THREAD_STATUS } from '@/shared/db/schema';

import type { ChatThreadListItem } from './chat.types';
import { CHAT_THREAD_SECTION, groupChatThreads } from './thread-grouping';

const NOW = new Date(2026, 11, 13, 14, 30, 0, 0).getTime();
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const startOfToday = (): number => new Date(2026, 11, 13, 0, 0, 0, 0).getTime();

const thread = (id: string, updatedAt: number): ChatThreadListItem => ({
  id,
  title: id,
  status: CHAT_THREAD_STATUS.READY,
  jobId: null,
  deckId: null,
  updatedAt,
  deckCards: 0,
});

const sectionIds = (threads: readonly ChatThreadListItem[], currentId: string | null) =>
  groupChatThreads(threads, currentId, NOW).map((section) => section.id);

describe('groupChatThreads', () => {
  it('returns no sections for an empty list', () => {
    expect(groupChatThreads([], null, NOW)).toEqual([]);
  });

  it('omits the current section when no thread is selected', () => {
    expect(sectionIds([thread('a', NOW)], null)).toEqual([CHAT_THREAD_SECTION.TODAY]);
  });

  it('omits the current section when the selected thread is absent', () => {
    expect(sectionIds([thread('a', NOW)], 'missing')).toEqual([CHAT_THREAD_SECTION.TODAY]);
  });

  it('places a thread updated exactly at midnight into today', () => {
    expect(sectionIds([thread('a', startOfToday())], null)).toEqual([CHAT_THREAD_SECTION.TODAY]);
  });

  it('places a thread one millisecond before midnight into this week', () => {
    expect(sectionIds([thread('a', startOfToday() - 1)], null)).toEqual([
      CHAT_THREAD_SECTION.THIS_WEEK,
    ]);
  });

  it('keeps the sixth day back inside this week and the seventh outside it', () => {
    const edge = startOfToday() - 6 * MS_PER_DAY;

    expect(sectionIds([thread('a', edge)], null)).toEqual([CHAT_THREAD_SECTION.THIS_WEEK]);
    expect(sectionIds([thread('b', edge - 1)], null)).toEqual([CHAT_THREAD_SECTION.EARLIER]);
  });

  it('treats a timestamp in the future as today rather than failing', () => {
    expect(sectionIds([thread('a', NOW + MS_PER_DAY)], null)).toEqual([CHAT_THREAD_SECTION.TODAY]);
  });

  it('lists the selected thread only under current, even when it is old', () => {
    const sections = groupChatThreads(
      [thread('old', startOfToday() - 90 * MS_PER_DAY)],
      'old',
      NOW,
    );

    expect(sections).toHaveLength(1);
    expect(sections[0]?.id).toBe(CHAT_THREAD_SECTION.CURRENT);
    expect(sections[0]?.threads.map((item) => item.id)).toEqual(['old']);
  });

  it('orders sections from current to earlier and drops empty ones', () => {
    const threads = [
      thread('today', NOW),
      thread('week', startOfToday() - 2 * MS_PER_DAY),
      thread('old', startOfToday() - 30 * MS_PER_DAY),
      thread('current', startOfToday() - 3 * MS_PER_DAY),
    ];

    expect(sectionIds(threads, 'current')).toEqual([
      CHAT_THREAD_SECTION.CURRENT,
      CHAT_THREAD_SECTION.TODAY,
      CHAT_THREAD_SECTION.THIS_WEEK,
      CHAT_THREAD_SECTION.EARLIER,
    ]);
  });

  it('preserves the incoming order inside a section', () => {
    const sections = groupChatThreads(
      [thread('first', NOW), thread('second', NOW - 1000), thread('third', NOW - 2000)],
      null,
      NOW,
    );

    expect(sections[0]?.threads.map((item) => item.id)).toEqual(['first', 'second', 'third']);
  });
});
