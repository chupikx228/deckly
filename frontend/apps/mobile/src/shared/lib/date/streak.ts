import { getDayStart, toDayKey } from './day-cutoff';

export const STREAK_WEEK_LENGTH = 7;

export interface DayLookup {
  has: (dayStart: number) => boolean;
}

export interface StreakDay {
  readonly dayStart: number;
  readonly isDone: boolean;
  readonly isToday: boolean;
}

export const toDayLookup = (dayKeys: Iterable<string>): DayLookup => {
  const keys = new Set(dayKeys);

  return { has: (dayStart) => keys.has(toDayKey(dayStart)) };
};

export const countStreakDays = (days: DayLookup, todayStart: number): number => {
  let day = days.has(todayStart) ? todayStart : getDayStart(todayStart - 1);
  let streak = 0;

  while (days.has(day)) {
    streak += 1;
    day = getDayStart(day - 1);
  }

  return streak;
};

export const buildStreakWeek = (days: DayLookup, todayStart: number): readonly StreakDay[] => {
  const week: StreakDay[] = [];
  let cursor = todayStart;

  for (let index = 0; index < STREAK_WEEK_LENGTH; index += 1) {
    week.unshift({
      dayStart: cursor,
      isDone: days.has(cursor),
      isToday: cursor === todayStart,
    });
    cursor = getDayStart(cursor - 1);
  }

  return week;
};
