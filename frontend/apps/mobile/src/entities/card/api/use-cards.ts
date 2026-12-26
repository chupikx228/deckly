import { and, eq, gt, lte, sql } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { cards, db } from '@/shared/db';
import { getNextDayCutoff } from '@/shared/lib';

export const useCardsDueTomorrow = (deckId: string, cutoff: number) => {
  const nextCutoff = getNextDayCutoff(cutoff);

  return useLiveQuery(
    db
      .select({ total: sql<number>`count(*)` })
      .from(cards)
      .where(
        and(
          eq(cards.deckId, deckId),
          eq(cards.isSuspended, false),
          gt(cards.due, cutoff),
          lte(cards.due, nextCutoff),
        ),
      ),
    [deckId, cutoff, nextCutoff],
  );
};

export const useCardsDueTomorrowTotal = (cutoff: number) => {
  const nextCutoff = getNextDayCutoff(cutoff);

  return useLiveQuery(
    db
      .select({ total: sql<number>`count(*)` })
      .from(cards)
      .where(and(eq(cards.isSuspended, false), gt(cards.due, cutoff), lte(cards.due, nextCutoff))),
    [cutoff, nextCutoff],
  );
};
