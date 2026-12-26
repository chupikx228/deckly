import { desc, eq, gte } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { cards, db, reviews } from '@/shared/db';

export const useReviewHistory = (since: number, limit: number) =>
  useLiveQuery(
    db
      .select({
        reviewedAt: reviews.reviewedAt,
        dayKey: reviews.dayKey,
        deckId: cards.deckId,
        rating: reviews.rating,
        durationMs: reviews.durationMs,
      })
      .from(reviews)
      .leftJoin(cards, eq(cards.id, reviews.cardId))
      .where(gte(reviews.reviewedAt, since))
      .orderBy(desc(reviews.reviewedAt))
      .limit(limit),
    [since, limit],
  );
