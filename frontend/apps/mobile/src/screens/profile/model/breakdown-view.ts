import type { TFunction } from 'i18next';

import { DECK_BADGE_TONE, type DeckBadgeTone } from '@/entities/deck';
import type { GradeTotals } from '@/shared/config';

import type { BreakdownRowView } from '../ui/deck-breakdown-sheet';

import type { DeckBreakdown, DeckBreakdownRow } from './review-groups';

export const GRADE_TONE: Readonly<Record<keyof GradeTotals, DeckBadgeTone>> = {
  again: DECK_BADGE_TONE.AGAIN,
  hard: DECK_BADGE_TONE.HARD,
  good: DECK_BADGE_TONE.GOOD,
  easy: DECK_BADGE_TONE.EASY,
};

export const toDayRows = (
  breakdown: DeckBreakdown,
  t: TFunction<'profile'>,
): readonly BreakdownRowView[] =>
  breakdown.rows.map((row: DeckBreakdownRow) => ({
    deck: row.deck,
    badge: { value: row.count, tone: DECK_BADGE_TONE.NEUTRAL },
    caption: t('breakdown.minutes', { count: row.minutes }),
    line: t('breakdown.firstTryOf', { done: row.firstTry, total: row.count }),
  }));

export const toGradeRows = (
  breakdown: DeckBreakdown,
  tone: DeckBadgeTone,
  t: TFunction<'profile'>,
): readonly BreakdownRowView[] =>
  breakdown.rows.map((row: DeckBreakdownRow) => ({
    deck: row.deck,
    badge: { value: row.count, tone },
    line: t('breakdown.shareOf', { count: row.count, total: row.total }),
  }));
