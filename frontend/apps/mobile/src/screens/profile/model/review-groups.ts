import type { Rating } from '@deckly/srs';

import type { DeckSummary } from '@/entities/deck';
import type { ReviewEntry } from '@/entities/review';
import { RATING } from '@/shared/config';

export interface DeckBreakdownRow {
  readonly deck: DeckSummary;
  readonly count: number;
  readonly total: number;
  readonly firstTry: number;
  readonly minutes: number;
}

export interface DeckBreakdown {
  readonly rows: readonly DeckBreakdownRow[];
  readonly count: number;
  readonly missing: number;
  readonly minutes: number;
}

const MINUTE_MS = 60 * 1000;

interface Tally {
  count: number;
  total: number;
  firstTry: number;
  durationMs: number;
}

const emptyTally = (): Tally => ({ count: 0, total: 0, firstTry: 0, durationMs: 0 });

const tallyOf = (byDeck: Map<string, Tally>, deckId: string): Tally => {
  const existing = byDeck.get(deckId);

  if (existing !== undefined) {
    return existing;
  }

  const created = emptyTally();
  byDeck.set(deckId, created);

  return created;
};

const toBreakdown = (
  byDeck: ReadonlyMap<string, Tally>,
  decks: ReadonlyMap<string, DeckSummary>,
  count: number,
  durationMs: number,
): DeckBreakdown => {
  const rows: DeckBreakdownRow[] = [];
  let shown = 0;

  for (const [deckId, tally] of byDeck) {
    const deck = decks.get(deckId);

    if (deck !== undefined) {
      shown += tally.count;
      rows.push({
        deck,
        count: tally.count,
        total: tally.total,
        firstTry: tally.firstTry,
        minutes: Math.round(tally.durationMs / MINUTE_MS),
      });
    }
  }

  rows.sort((left, right) => right.count - left.count);

  return {
    rows,
    count,
    missing: count - shown,
    minutes: Math.round(durationMs / MINUTE_MS),
  };
};

export const breakdownByDay = (
  entries: readonly ReviewEntry[],
  decks: ReadonlyMap<string, DeckSummary>,
  dayKey: string,
): DeckBreakdown => {
  const byDeck = new Map<string, Tally>();
  let count = 0;
  let durationMs = 0;

  for (const entry of entries) {
    if (entry.dayKey !== dayKey) {
      continue;
    }

    count += 1;
    durationMs += entry.durationMs;

    if (entry.deckId !== null) {
      const tally = tallyOf(byDeck, entry.deckId);
      tally.count += 1;
      tally.total += 1;
      tally.durationMs += entry.durationMs;

      if (entry.rating !== RATING.AGAIN) {
        tally.firstTry += 1;
      }
    }
  }

  return toBreakdown(byDeck, decks, count, durationMs);
};

export const breakdownByRating = (
  entries: readonly ReviewEntry[],
  decks: ReadonlyMap<string, DeckSummary>,
  rating: Rating,
  since: number,
): DeckBreakdown => {
  const byDeck = new Map<string, Tally>();
  let count = 0;
  let durationMs = 0;

  for (const entry of entries) {
    if (entry.reviewedAt < since || entry.deckId === null) {
      continue;
    }

    const tally = tallyOf(byDeck, entry.deckId);
    tally.total += 1;

    if (entry.rating === rating) {
      count += 1;
      durationMs += entry.durationMs;
      tally.count += 1;
      tally.durationMs += entry.durationMs;
    }
  }

  for (const [deckId, tally] of byDeck) {
    if (tally.count === 0) {
      byDeck.delete(deckId);
    }
  }

  const orphans = entries.filter(
    (entry) => entry.reviewedAt >= since && entry.deckId === null && entry.rating === rating,
  ).length;

  return toBreakdown(byDeck, decks, count + orphans, durationMs);
};

export const decksById = (decks: readonly DeckSummary[]): ReadonlyMap<string, DeckSummary> =>
  new Map(decks.map((deck) => [deck.id, deck]));
