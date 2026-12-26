import type { ChatThreadDraft, ChatThreadStatus } from '@/shared/db';

export interface ChatThreadSummary {
  readonly id: string;
  readonly title: string;
  readonly status: ChatThreadStatus;
  readonly jobId: string | null;
  readonly deckId: string | null;
  readonly draft: ChatThreadDraft;
  readonly updatedAt: number;
}

export interface ChatThreadListItem {
  readonly id: string;
  readonly title: string;
  readonly status: ChatThreadStatus;
  readonly jobId: string | null;
  readonly deckId: string | null;
  readonly updatedAt: number;
  readonly deckCards: number;
}
