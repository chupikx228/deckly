import { desc, eq, sql } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { CARD_STATE } from '@/shared/config';
import { cards, db, decks } from '@/shared/db';
import type { DailyLimits } from '@/shared/model';

const countWhere = (condition: ReturnType<typeof sql>) =>
  sql<number>`coalesce(sum(case when ${cards.id} is not null and ${cards.isSuspended} = 0 and ${condition} then 1 else 0 end), 0)`;

const dueCardsColumn = (cutoff: number, { dailyNewLimit, dailyReviewLimit }: DailyLimits) => {
  const learning = countWhere(
    sql`${cards.state} in (${CARD_STATE.LEARNING}, ${CARD_STATE.RELEARNING}) and ${cards.due} <= ${cutoff}`,
  );
  const review = countWhere(
    sql`${cards.state} = ${CARD_STATE.REVIEW} and ${cards.due} <= ${cutoff}`,
  );
  const fresh = countWhere(sql`${cards.state} = ${CARD_STATE.NEW}`);

  return sql<number>`${learning} + min(${review}, ${Math.max(dailyReviewLimit, 0)}) + min(${fresh}, ${Math.max(dailyNewLimit, 0)})`;
};

const summaryColumns = (cutoff: number, limits: DailyLimits) => ({
  id: decks.id,
  title: decks.title,
  description: decks.description,
  sourceKind: decks.sourceKind,
  updatedAt: decks.updatedAt,
  totalCards: sql<number>`count(${cards.id})`,
  dueCards: dueCardsColumn(cutoff, limits),
});

export const useDeckSummaries = (cutoff: number, limits: DailyLimits) =>
  useLiveQuery(
    db
      .select(summaryColumns(cutoff, limits))
      .from(decks)
      .leftJoin(cards, eq(cards.deckId, decks.id))
      .where(eq(decks.isArchived, false))
      .groupBy(decks.id)
      .orderBy(desc(decks.updatedAt)),
    [cutoff, limits.dailyNewLimit, limits.dailyReviewLimit],
  );

export const useDeck = (deckId: string) =>
  useLiveQuery(db.select().from(decks).where(eq(decks.id, deckId)).limit(1), [deckId]);

export const useDeckSummary = (deckId: string, cutoff: number, limits: DailyLimits) =>
  useLiveQuery(
    db
      .select(summaryColumns(cutoff, limits))
      .from(decks)
      .leftJoin(cards, eq(cards.deckId, decks.id))
      .where(eq(decks.id, deckId))
      .groupBy(decks.id)
      .limit(1),
    [deckId, cutoff, limits.dailyNewLimit, limits.dailyReviewLimit],
  );
