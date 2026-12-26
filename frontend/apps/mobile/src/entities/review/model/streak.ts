import { getDayStart } from '@/shared/lib/date/day-cutoff';
import {
  buildStreakWeek,
  countStreakDays,
  toDayLookup,
  type StreakDay,
} from '@/shared/lib/date/streak';

import type { ReviewEntry } from './review.types';

export interface StreakState {
  readonly days: number;
  readonly week: readonly StreakDay[];
}

export const buildStreakState = (entries: readonly ReviewEntry[], now: number): StreakState => {
  const days = toDayLookup(entries.map((entry) => entry.dayKey));
  const todayStart = getDayStart(now);

  return {
    days: countStreakDays(days, todayStart),
    week: buildStreakWeek(days, todayStart),
  };
};
