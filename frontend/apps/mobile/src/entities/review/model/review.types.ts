import type { Rating } from '@deckly/srs';

export interface ReviewEntry {
  readonly reviewedAt: number;
  readonly dayKey: string;
  readonly deckId: string | null;
  readonly rating: Rating;
  readonly durationMs: number;
}
