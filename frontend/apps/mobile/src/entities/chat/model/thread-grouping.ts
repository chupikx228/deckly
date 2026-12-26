import type { ChatThreadListItem } from './chat.types';

export const CHAT_THREAD_SECTION = {
  CURRENT: 'current',
  TODAY: 'today',
  THIS_WEEK: 'thisWeek',
  EARLIER: 'earlier',
} as const;

export type ChatThreadSectionId = (typeof CHAT_THREAD_SECTION)[keyof typeof CHAT_THREAD_SECTION];

export interface ChatThreadSection {
  readonly id: ChatThreadSectionId;
  readonly threads: readonly ChatThreadListItem[];
}

const WEEK_SPAN_DAYS = 6;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const startOfDay = (timestamp: number): number => {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
};

const sectionFor = (updatedAt: number, now: number): ChatThreadSectionId => {
  const today = startOfDay(now);

  if (updatedAt >= today) {
    return CHAT_THREAD_SECTION.TODAY;
  }

  if (updatedAt >= today - WEEK_SPAN_DAYS * MS_PER_DAY) {
    return CHAT_THREAD_SECTION.THIS_WEEK;
  }

  return CHAT_THREAD_SECTION.EARLIER;
};

const SECTION_ORDER = [
  CHAT_THREAD_SECTION.CURRENT,
  CHAT_THREAD_SECTION.TODAY,
  CHAT_THREAD_SECTION.THIS_WEEK,
  CHAT_THREAD_SECTION.EARLIER,
] as const;

export const groupChatThreads = (
  threads: readonly ChatThreadListItem[],
  currentThreadId: string | null,
  now: number,
): readonly ChatThreadSection[] => {
  const buckets = new Map<ChatThreadSectionId, ChatThreadListItem[]>();

  for (const thread of threads) {
    const id =
      thread.id === currentThreadId
        ? CHAT_THREAD_SECTION.CURRENT
        : sectionFor(thread.updatedAt, now);
    const bucket = buckets.get(id);

    if (bucket === undefined) {
      buckets.set(id, [thread]);
      continue;
    }

    bucket.push(thread);
  }

  return SECTION_ORDER.flatMap((id) => {
    const threadsInSection = buckets.get(id);

    return threadsInSection === undefined ? [] : [{ id, threads: threadsInSection }];
  });
};
