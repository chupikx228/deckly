import type { DeckSourceKind } from '@/shared/db';

export interface DeckSummary {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly sourceKind: DeckSourceKind;
  readonly updatedAt: number;
  readonly totalCards: number;
  readonly dueCards: number;
}
