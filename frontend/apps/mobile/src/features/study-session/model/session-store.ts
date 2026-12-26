import { create } from 'zustand';

import {
  EMPTY_GRADE_TOTALS,
  GRADE_KEY,
  RATING,
  RATING_ORDER,
  type GradeTotals,
  type Rating,
} from '@/shared/config';

import type { StudyCard } from './build-queue';

export type RatingTally = Record<Rating, number>;

const emptyTally = (): RatingTally =>
  RATING_ORDER.reduce<RatingTally>(
    (tally, rating) => ({ ...tally, [rating]: 0 }),
    {} as RatingTally,
  );

interface SessionState {
  readonly deckId: string | null;
  readonly queue: readonly StudyCard[];
  readonly index: number;
  readonly isRevealed: boolean;
  readonly startedAt: number | null;
  readonly finishedAt: number | null;
  readonly shownAt: number | null;
  readonly tally: RatingTally;
  readonly lapsed: readonly StudyCard[];
  start: (deckId: string, queue: readonly StudyCard[], now: number) => void;
  reveal: (now: number) => void;
  advance: (rating: Rating, now: number) => void;
  reset: () => void;
}

const initialState = {
  deckId: null,
  queue: [],
  index: 0,
  isRevealed: false,
  startedAt: null,
  finishedAt: null,
  shownAt: null,
  tally: emptyTally(),
  lapsed: [],
} as const;

export const useSessionStore = create<SessionState>()((set, get) => ({
  ...initialState,
  tally: emptyTally(),

  start: (deckId, queue, now) => {
    set({
      deckId,
      queue,
      index: 0,
      isRevealed: false,
      startedAt: now,
      finishedAt: null,
      shownAt: now,
      tally: emptyTally(),
      lapsed: [],
    });
  },

  reveal: () => {
    set({ isRevealed: true });
  },

  advance: (rating, now) => {
    const { index, queue, tally, lapsed } = get();
    const nextIndex = index + 1;
    const isLast = nextIndex >= queue.length;
    const current = queue[index];

    set({
      index: nextIndex,
      isRevealed: false,
      shownAt: now,
      tally: { ...tally, [rating]: tally[rating] + 1 },
      lapsed: rating === RATING.AGAIN && current !== undefined ? [...lapsed, current] : lapsed,
      finishedAt: isLast ? now : null,
    });
  },

  reset: () => {
    set({ ...initialState, tally: emptyTally(), lapsed: [] });
  },
}));

export const selectCurrentCard = (state: SessionState): StudyCard | undefined =>
  state.queue[state.index];

export const selectTotal = (state: SessionState): number => state.queue.length;

export const selectPosition = (state: SessionState): number =>
  Math.min(state.index + 1, state.queue.length);

export const selectReviewedCount = (state: SessionState): number =>
  RATING_ORDER.reduce((total, rating) => total + state.tally[rating], 0);

export const selectAccuracy = (state: SessionState): number | null => {
  const reviewed = selectReviewedCount(state);

  return reviewed === 0 ? null : (reviewed - state.tally[RATING.AGAIN]) / reviewed;
};

export const selectDurationMs = (state: SessionState): number =>
  state.startedAt === null || state.finishedAt === null ? 0 : state.finishedAt - state.startedAt;

export const selectLapsed = (state: SessionState): readonly StudyCard[] => state.lapsed;

export const selectTally = (state: SessionState): RatingTally => state.tally;

export const toGradeTotals = (tally: RatingTally): GradeTotals =>
  RATING_ORDER.reduce<GradeTotals>(
    (totals, rating) => ({ ...totals, [GRADE_KEY[rating]]: tally[rating] }),
    EMPTY_GRADE_TOTALS,
  );
