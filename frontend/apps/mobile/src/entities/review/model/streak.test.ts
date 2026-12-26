import { RATING } from '@deckly/srs';
import { describe, expect, it } from 'vitest';

import { getDayStart, toDayKey } from '@/shared/lib/date/day-cutoff';

import { buildStreakState } from './streak';
import type { ReviewEntry } from './review.types';

const NOW = new Date(2026, 11, 24, 12, 0, 0, 0).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

const noon = (daysAgo: number): number => getDayStart(NOW) - daysAgo * DAY_MS + DAY_MS / 2;

const entry = (reviewedAt: number, dayKey = toDayKey(reviewedAt)): ReviewEntry => ({
  deckId: 'deck-1',
  reviewedAt,
  dayKey,
  rating: RATING.GOOD,
  durationMs: 1_000,
});

describe('buildStreakState', () => {
  it('counts nothing without reviews', () => {
    expect(buildStreakState([], NOW).days).toBe(0);
  });

  it('counts consecutive stored days', () => {
    const state = buildStreakState([entry(noon(0)), entry(noon(1)), entry(noon(2))], NOW);

    expect(state.days).toBe(3);
  });

  it('counts the day a review was stored under, not the day its timestamp now falls in', () => {
    const shifted = entry(noon(0), toDayKey(noon(3)));

    expect(buildStreakState([shifted, entry(noon(1)), entry(noon(2))], NOW).days).toBe(3);
  });

  it('breaks the streak when the stored day is missing', () => {
    expect(buildStreakState([entry(noon(0)), entry(noon(2))], NOW).days).toBe(1);
  });

  it('ignores a review whose day key was never backfilled', () => {
    expect(buildStreakState([entry(noon(0), '')], NOW).days).toBe(0);
  });

  it('marks the stored days in the visible week', () => {
    const state = buildStreakState([entry(noon(0)), entry(noon(2))], NOW);

    expect(state.week.map((day) => day.isDone)).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
      true,
    ]);
  });
});
