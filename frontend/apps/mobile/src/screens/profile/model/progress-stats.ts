import { RATING } from '@deckly/srs';

import type { ReviewEntry } from '@/entities/review';
import { GRADE_KEY, type GradeTotals } from '@/shared/config';
import { getDayStart, toDayKey } from '@/shared/lib/date/day-cutoff';
import { countStreakDays, toDayLookup } from '@/shared/lib/date/streak';

export const PROGRESS_WEEK_LENGTH = 7;

export interface ProgressDay {
  readonly dayStart: number;
  readonly count: number;
  readonly isToday: boolean;
}

export interface ProgressStats {
  readonly days: readonly ProgressDay[];
  readonly peakCount: number;
  readonly streakDays: number;
  readonly reviewedToday: number;
  readonly firstTryRatio: number | null;
  readonly todayMinutes: number;
  readonly grades: GradeTotals;
  readonly gradeTotal: number;
}

const MINUTE_MS = 60 * 1000;

const buildDayStarts = (now: number): readonly number[] => {
  const starts: number[] = [];
  let cursor = getDayStart(now);

  for (let index = 0; index < PROGRESS_WEEK_LENGTH; index += 1) {
    starts.unshift(cursor);
    cursor = getDayStart(cursor - 1);
  }

  return starts;
};

const countByDay = (entries: readonly ReviewEntry[]): ReadonlyMap<string, number> => {
  const counts = new Map<string, number>();

  for (const entry of entries) {
    counts.set(entry.dayKey, (counts.get(entry.dayKey) ?? 0) + 1);
  }

  return counts;
};

const sumGrades = (entries: readonly ReviewEntry[], since: number): GradeTotals => {
  const totals = { again: 0, hard: 0, good: 0, easy: 0 };

  for (const entry of entries) {
    if (entry.reviewedAt >= since) {
      totals[GRADE_KEY[entry.rating]] += 1;
    }
  }

  return totals;
};

export const buildProgressStats = (entries: readonly ReviewEntry[], now: number): ProgressStats => {
  const dayStarts = buildDayStarts(now);
  const todayStart = dayStarts[dayStarts.length - 1] ?? getDayStart(now);
  const weekStart = dayStarts[0] ?? todayStart;
  const counts = countByDay(entries);

  const todayKey = toDayKey(todayStart);

  const days = dayStarts.map((dayStart) => ({
    dayStart,
    count: counts.get(toDayKey(dayStart)) ?? 0,
    isToday: dayStart === todayStart,
  }));

  const today = entries.filter((entry) => entry.dayKey === todayKey);
  const firstTry = today.filter((entry) => entry.rating !== RATING.AGAIN).length;
  const durationMs = today.reduce((total, entry) => total + entry.durationMs, 0);
  const grades = sumGrades(entries, weekStart);

  return {
    days,
    peakCount: days.reduce((peak, day) => Math.max(peak, day.count), 0),
    streakDays: countStreakDays(toDayLookup(counts.keys()), todayStart),
    reviewedToday: today.length,
    firstTryRatio: today.length === 0 ? null : firstTry / today.length,
    todayMinutes: Math.round(durationMs / MINUTE_MS),
    grades,
    gradeTotal: grades.again + grades.hard + grades.good + grades.easy,
  };
};
