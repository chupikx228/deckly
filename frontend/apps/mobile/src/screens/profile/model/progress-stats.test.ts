import { RATING } from '@deckly/srs';
import { describe, expect, it } from 'vitest';

import type { ReviewEntry } from '@/entities/review';
import { toDayKey } from '@/shared/lib/date/day-cutoff';

import { PROGRESS_WEEK_LENGTH, buildProgressStats } from './progress-stats';

const at = (day: number, hour: number, minute = 0): number =>
  new Date(2026, 0, day, hour, minute, 0, 0).getTime();

const NOW = at(15, 12);

const entry = (
  reviewedAt: number,
  rating: ReviewEntry['rating'] = RATING.GOOD,
  durationMs = 1_000,
): ReviewEntry => ({
  reviewedAt,
  dayKey: toDayKey(reviewedAt),
  deckId: 'deck-1',
  rating,
  durationMs,
});

describe('buildProgressStats', () => {
  it('returns a full empty week when there are no reviews', () => {
    const stats = buildProgressStats([], NOW);

    expect(stats.days).toHaveLength(PROGRESS_WEEK_LENGTH);
    expect(stats.days.every((day) => day.count === 0)).toBe(true);
    expect(stats.peakCount).toBe(0);
    expect(stats.streakDays).toBe(0);
    expect(stats.reviewedToday).toBe(0);
    expect(stats.firstTryRatio).toBeNull();
    expect(stats.todayMinutes).toBe(0);
    expect(stats.gradeTotal).toBe(0);
  });

  it('puts the week in order and marks only the last day as today', () => {
    const stats = buildProgressStats([], NOW);
    const todayFlags = stats.days.map((day) => day.isToday);

    expect(todayFlags).toEqual([false, false, false, false, false, false, true]);
    expect(stats.days.map((day) => day.dayStart)).toEqual(
      [...stats.days].map((day) => day.dayStart).sort((a, b) => a - b),
    );
  });

  it('counts a review made after the rollover hour as today', () => {
    const stats = buildProgressStats([entry(at(15, 4))], NOW);

    expect(stats.reviewedToday).toBe(1);
    expect(stats.days[6]?.count).toBe(1);
  });

  it('counts a review made just before the rollover hour as the previous day', () => {
    const stats = buildProgressStats([entry(at(15, 3, 59))], NOW);

    expect(stats.reviewedToday).toBe(0);
    expect(stats.days[5]?.count).toBe(1);
    expect(stats.days[6]?.count).toBe(0);
  });

  it('counts consecutive days ending today as a streak', () => {
    const entries = [entry(at(15, 10)), entry(at(14, 10)), entry(at(13, 10))];

    expect(buildProgressStats(entries, NOW).streakDays).toBe(3);
  });

  it('keeps the streak alive on a day with no reviews yet', () => {
    const entries = [entry(at(14, 10)), entry(at(13, 10))];

    expect(buildProgressStats(entries, NOW).streakDays).toBe(2);
  });

  it('stops the streak at the first missing day', () => {
    const entries = [entry(at(14, 10)), entry(at(12, 10))];

    expect(buildProgressStats(entries, NOW).streakDays).toBe(1);
  });

  it('reports the share of today that was not rated again', () => {
    const entries = [
      entry(at(15, 10), RATING.GOOD),
      entry(at(15, 11), RATING.EASY),
      entry(at(15, 11), RATING.HARD),
      entry(at(15, 11), RATING.AGAIN),
    ];

    expect(buildProgressStats(entries, NOW).firstTryRatio).toBe(0.75);
  });

  it('reports a zero share when every answer today was again', () => {
    const stats = buildProgressStats([entry(at(15, 10), RATING.AGAIN)], NOW);

    expect(stats.firstTryRatio).toBe(0);
  });

  it('rounds today time to the nearest minute', () => {
    const half = buildProgressStats([entry(at(15, 10), RATING.GOOD, 90_000)], NOW);
    const under = buildProgressStats([entry(at(15, 10), RATING.GOOD, 29_999)], NOW);

    expect(half.todayMinutes).toBe(2);
    expect(under.todayMinutes).toBe(0);
  });

  it('leaves reviews older than the week out of the grade totals', () => {
    const stats = buildProgressStats([entry(at(5, 10), RATING.GOOD)], NOW);

    expect(stats.gradeTotal).toBe(0);
    expect(stats.grades.good).toBe(0);
  });

  it('takes the peak from the busiest day of the week only', () => {
    const entries = [
      ...Array.from({ length: 5 }, () => entry(at(13, 10))),
      ...Array.from({ length: 2 }, () => entry(at(15, 10))),
      ...Array.from({ length: 9 }, () => entry(at(5, 10))),
    ];

    expect(buildProgressStats(entries, NOW).peakCount).toBe(5);
  });

  it('ignores a review dated in the future', () => {
    const stats = buildProgressStats([entry(at(16, 10))], NOW);

    expect(stats.reviewedToday).toBe(0);
    expect(stats.days.every((day) => day.count === 0)).toBe(true);
  });

  it('splits the week grades by rating', () => {
    const entries = [
      entry(at(14, 10), RATING.AGAIN),
      entry(at(14, 10), RATING.HARD),
      entry(at(13, 10), RATING.GOOD),
      entry(at(13, 10), RATING.GOOD),
      entry(at(12, 10), RATING.EASY),
    ];
    const stats = buildProgressStats(entries, NOW);

    expect(stats.grades).toEqual({ again: 1, hard: 1, good: 2, easy: 1 });
    expect(stats.gradeTotal).toBe(5);
  });
});
