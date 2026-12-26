import { describe, expect, it } from 'vitest';

import { getDayStart, toDayKey } from './day-cutoff';
import { buildStreakWeek, countStreakDays, toDayLookup, STREAK_WEEK_LENGTH } from './streak';

const NOW = new Date('2026-12-24T12:00:00Z').getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

const daysAgo = (count: number): number => getDayStart(NOW) - count * DAY_MS + DAY_MS / 2;

const keysOf = (timestamps: readonly number[]) => toDayLookup(timestamps.map((at) => toDayKey(at)));

describe('countStreakDays', () => {
  it('returns zero when nothing was ever reviewed', () => {
    expect(countStreakDays(keysOf([]), getDayStart(NOW))).toBe(0);
  });

  it('counts consecutive days ending today', () => {
    const days = keysOf([daysAgo(0), daysAgo(1), daysAgo(2)]);

    expect(countStreakDays(days, getDayStart(NOW))).toBe(3);
  });

  it('keeps the streak alive on a day with no reviews yet', () => {
    const days = keysOf([daysAgo(1), daysAgo(2)]);

    expect(countStreakDays(days, getDayStart(NOW))).toBe(2);
  });

  it('stops at the first missed day', () => {
    const days = keysOf([daysAgo(0), daysAgo(1), daysAgo(3)]);

    expect(countStreakDays(days, getDayStart(NOW))).toBe(2);
  });

  it('drops to zero once two days in a row are missed', () => {
    const days = keysOf([daysAgo(2), daysAgo(3)]);

    expect(countStreakDays(days, getDayStart(NOW))).toBe(0);
  });

  it('counts a day once however many reviews it holds', () => {
    const days = keysOf([daysAgo(0), daysAgo(0), daysAgo(0)]);

    expect(countStreakDays(days, getDayStart(NOW))).toBe(1);
  });
});

describe('buildStreakWeek', () => {
  const weekOf = (timestamps: readonly number[]) =>
    buildStreakWeek(keysOf(timestamps), getDayStart(NOW));

  it('always returns a full week ending today', () => {
    const week = weekOf([]);

    expect(week).toHaveLength(STREAK_WEEK_LENGTH);
    expect(week[STREAK_WEEK_LENGTH - 1]?.isToday).toBe(true);
    expect(week.filter((day) => day.isToday)).toHaveLength(1);
  });

  it('marks only the days that hold a review', () => {
    expect(weekOf([daysAgo(0), daysAgo(2)]).map((day) => day.isDone)).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
      true,
    ]);
  });

  it('marks nothing when every review falls outside the visible week', () => {
    expect(weekOf([daysAgo(30)]).every((day) => !day.isDone)).toBe(true);
  });

  it('returns ascending, distinct day starts', () => {
    const starts = weekOf([]).map((day) => day.dayStart);

    expect(new Set(starts).size).toBe(STREAK_WEEK_LENGTH);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
  });
});
