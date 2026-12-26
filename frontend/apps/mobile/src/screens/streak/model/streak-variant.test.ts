import { describe, expect, it } from 'vitest';

import {
  resolveStreakVariant,
  STREAK_BACKGROUND,
  STREAK_MILESTONE_DAYS,
  STREAK_WEEK_STYLE,
} from './streak-variant';

describe('resolveStreakVariant', () => {
  it.each(STREAK_MILESTONE_DAYS)('treats %i as a milestone', (days) => {
    expect(resolveStreakVariant(days).isMilestone).toBe(true);
  });

  it.each([1, 2, 3, 5, 9, 11, 15, 17, 19, 29, 31, 45])(
    'falls back to the plain celebration for %i',
    (days) => {
      const variant = resolveStreakVariant(days);

      expect(variant.isMilestone).toBe(false);
      expect(variant.background).toBe(STREAK_BACKGROUND.NEUTRAL);
      expect(variant.week).toBe(STREAK_WEEK_STYLE.BAR);
      expect(variant.hasShare).toBe(false);
    },
  );

  it.each([60, 90, 120])('reuses the thirty-day celebration on %i', (days) => {
    expect(resolveStreakVariant(days)).toEqual(resolveStreakVariant(30));
  });

  it('survives a zero or negative count without a milestone', () => {
    expect(resolveStreakVariant(0).isMilestone).toBe(false);
    expect(resolveStreakVariant(-1).isMilestone).toBe(false);
  });

  it('floods the background only on the milestones the videos flood', () => {
    const flooded = STREAK_MILESTONE_DAYS.filter(
      (days) => resolveStreakVariant(days).background === STREAK_BACKGROUND.FLOOD,
    );

    expect(flooded).toEqual([14, 18, 30]);
  });
});
