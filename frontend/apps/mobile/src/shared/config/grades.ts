import { RATING, type Rating } from './note-types';

export interface GradeTotals {
  readonly again: number;
  readonly hard: number;
  readonly good: number;
  readonly easy: number;
}

export const GRADE_KEY: Readonly<Record<Rating, keyof GradeTotals>> = {
  [RATING.AGAIN]: 'again',
  [RATING.HARD]: 'hard',
  [RATING.GOOD]: 'good',
  [RATING.EASY]: 'easy',
};

export const EMPTY_GRADE_TOTALS: GradeTotals = { again: 0, hard: 0, good: 0, easy: 0 };
