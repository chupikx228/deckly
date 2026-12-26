import { describe, expect, it } from 'vitest';

import type { DeckSummary } from '@/entities/deck';
import type { ReviewEntry } from '@/entities/review';
import { DECK_SOURCE_KIND } from '@/shared/db/schema/decks';
import { RATING } from '@/shared/config/note-types';

import { breakdownByDay, breakdownByRating, decksById } from './review-groups';

const deck = (id: string, totalCards = 10): DeckSummary => ({
  id,
  title: id,
  description: null,
  sourceKind: DECK_SOURCE_KIND.GENERATED,
  updatedAt: 0,
  totalCards,
  dueCards: 0,
});

const entry = (
  deckId: string | null,
  rating: ReviewEntry['rating'] = RATING.GOOD,
  extra: Partial<Pick<ReviewEntry, 'dayKey' | 'reviewedAt' | 'durationMs'>> = {},
): ReviewEntry => ({
  reviewedAt: extra.reviewedAt ?? 1000,
  dayKey: extra.dayKey ?? '2026-12-18',
  deckId,
  rating,
  durationMs: extra.durationMs ?? 60_000,
});

const known = decksById([deck('a'), deck('b')]);

describe('breakdownByDay', () => {
  it('is empty for a day with no reviews', () => {
    const result = breakdownByDay([entry('a')], known, '2026-12-17');

    expect(result.rows).toEqual([]);
    expect(result.count).toBe(0);
    expect(result.missing).toBe(0);
  });

  it('groups a day by deck and sorts the busiest first', () => {
    const result = breakdownByDay(
      [entry('a'), entry('b'), entry('b'), entry('b')],
      known,
      '2026-12-18',
    );

    expect(result.rows.map((row) => row.deck.id)).toEqual(['b', 'a']);
    expect(result.rows[0]?.count).toBe(3);
    expect(result.count).toBe(4);
  });

  it('ignores other days', () => {
    const result = breakdownByDay(
      [entry('a'), entry('a', RATING.GOOD, { dayKey: '2026-12-17' })],
      known,
      '2026-12-18',
    );

    expect(result.count).toBe(1);
  });

  it('counts a review whose card was deleted as missing, not as zero', () => {
    const result = breakdownByDay([entry('a'), entry(null)], known, '2026-12-18');

    expect(result.count).toBe(2);
    expect(result.missing).toBe(1);
    expect(result.rows).toHaveLength(1);
  });

  it('counts a review in an unknown deck as missing', () => {
    const result = breakdownByDay([entry('a'), entry('archived')], known, '2026-12-18');

    expect(result.count).toBe(2);
    expect(result.missing).toBe(1);
  });

  it('counts anything but Again as a first try', () => {
    const result = breakdownByDay(
      [entry('a', RATING.AGAIN), entry('a', RATING.HARD), entry('a', RATING.EASY)],
      known,
      '2026-12-18',
    );

    expect(result.rows[0]?.firstTry).toBe(2);
  });

  it('rounds the time spent to whole minutes', () => {
    const result = breakdownByDay(
      [entry('a', RATING.GOOD, { durationMs: 90_000 })],
      known,
      '2026-12-18',
    );

    expect(result.minutes).toBe(2);
    expect(result.rows[0]?.minutes).toBe(2);
  });
});

describe('breakdownByRating', () => {
  it('is empty when nobody answered that way', () => {
    const result = breakdownByRating([entry('a', RATING.GOOD)], known, RATING.AGAIN, 0);

    expect(result.rows).toEqual([]);
    expect(result.count).toBe(0);
  });

  it('keeps the deck total so the share can be shown', () => {
    const result = breakdownByRating(
      [entry('a', RATING.AGAIN), entry('a', RATING.GOOD), entry('a', RATING.GOOD)],
      known,
      RATING.AGAIN,
      0,
    );

    expect(result.rows[0]?.count).toBe(1);
    expect(result.rows[0]?.total).toBe(3);
  });

  it('drops a deck where that rating never happened', () => {
    const result = breakdownByRating(
      [entry('a', RATING.AGAIN), entry('b', RATING.GOOD)],
      known,
      RATING.AGAIN,
      0,
    );

    expect(result.rows.map((row) => row.deck.id)).toEqual(['a']);
  });

  it('ignores reviews older than the window', () => {
    const result = breakdownByRating(
      [
        entry('a', RATING.AGAIN, { reviewedAt: 100 }),
        entry('a', RATING.AGAIN, { reviewedAt: 900 }),
      ],
      known,
      RATING.AGAIN,
      500,
    );

    expect(result.count).toBe(1);
  });

  it('counts a deckless review of that rating as missing', () => {
    const result = breakdownByRating(
      [entry('a', RATING.AGAIN), entry(null, RATING.AGAIN)],
      known,
      RATING.AGAIN,
      0,
    );

    expect(result.count).toBe(2);
    expect(result.missing).toBe(1);
  });

  it('sorts the worst deck first', () => {
    const result = breakdownByRating(
      [entry('a', RATING.AGAIN), entry('b', RATING.AGAIN), entry('b', RATING.AGAIN)],
      known,
      RATING.AGAIN,
      0,
    );

    expect(result.rows.map((row) => row.deck.id)).toEqual(['b', 'a']);
  });
});
