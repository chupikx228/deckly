export const STREAK_BACKGROUND = {
  NEUTRAL: 'neutral',
  FLOOD: 'flood',
} as const;

export const STREAK_BURST = {
  RING: 'ring',
  RAYS: 'rays',
  SPARKS: 'sparks',
} as const;

export const STREAK_WEEK_STYLE = {
  BAR: 'bar',
  CHECKS: 'checks',
} as const;

export const STREAK_COUNTER = {
  TICKER: 'ticker',
  SPRING: 'spring',
} as const;

export type StreakBackground = (typeof STREAK_BACKGROUND)[keyof typeof STREAK_BACKGROUND];
export type StreakBurst = (typeof STREAK_BURST)[keyof typeof STREAK_BURST];
export type StreakWeekStyle = (typeof STREAK_WEEK_STYLE)[keyof typeof STREAK_WEEK_STYLE];
export type StreakCounter = (typeof STREAK_COUNTER)[keyof typeof STREAK_COUNTER];

export interface StreakVariant {
  readonly background: StreakBackground;
  readonly burst: StreakBurst;
  readonly week: StreakWeekStyle;
  readonly counter: StreakCounter;
  readonly isMilestone: boolean;
  readonly hasShare: boolean;
}

const BASE_VARIANT: StreakVariant = {
  background: STREAK_BACKGROUND.NEUTRAL,
  burst: STREAK_BURST.RING,
  week: STREAK_WEEK_STYLE.BAR,
  counter: STREAK_COUNTER.TICKER,
  isMilestone: false,
  hasShare: false,
};

export const STREAK_MILESTONE_DAYS = [4, 10, 14, 16, 18, 30] as const;

const MILESTONE_VARIANTS: Readonly<Record<number, StreakVariant>> = {
  4: {
    background: STREAK_BACKGROUND.NEUTRAL,
    burst: STREAK_BURST.SPARKS,
    week: STREAK_WEEK_STYLE.CHECKS,
    counter: STREAK_COUNTER.SPRING,
    isMilestone: true,
    hasShare: false,
  },
  10: {
    background: STREAK_BACKGROUND.NEUTRAL,
    burst: STREAK_BURST.RING,
    week: STREAK_WEEK_STYLE.BAR,
    counter: STREAK_COUNTER.TICKER,
    isMilestone: true,
    hasShare: false,
  },
  14: {
    background: STREAK_BACKGROUND.FLOOD,
    burst: STREAK_BURST.SPARKS,
    week: STREAK_WEEK_STYLE.CHECKS,
    counter: STREAK_COUNTER.SPRING,
    isMilestone: true,
    hasShare: false,
  },
  16: {
    background: STREAK_BACKGROUND.NEUTRAL,
    burst: STREAK_BURST.RAYS,
    week: STREAK_WEEK_STYLE.BAR,
    counter: STREAK_COUNTER.SPRING,
    isMilestone: true,
    hasShare: false,
  },
  18: {
    background: STREAK_BACKGROUND.FLOOD,
    burst: STREAK_BURST.RING,
    week: STREAK_WEEK_STYLE.BAR,
    counter: STREAK_COUNTER.SPRING,
    isMilestone: true,
    hasShare: false,
  },
  30: {
    background: STREAK_BACKGROUND.FLOOD,
    burst: STREAK_BURST.SPARKS,
    week: STREAK_WEEK_STYLE.CHECKS,
    counter: STREAK_COUNTER.SPRING,
    isMilestone: true,
    hasShare: true,
  },
};

const REPEAT_EVERY = 30;

export const resolveStreakVariant = (days: number): StreakVariant => {
  const exact = MILESTONE_VARIANTS[days];

  if (exact !== undefined) {
    return exact;
  }

  if (days > REPEAT_EVERY && days % REPEAT_EVERY === 0) {
    return MILESTONE_VARIANTS[REPEAT_EVERY] ?? BASE_VARIANT;
  }

  return BASE_VARIANT;
};
