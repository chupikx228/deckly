import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, View } from 'react-native';

import { previewCard } from '@/entities/card';
import { useDeck } from '@/entities/deck';
import { pickRowImage, pickRowImageByRemoteId, useNoteMedia } from '@/entities/media';
import { CARD_FACE_KIND } from '@/entities/note';
import {
  getStudyFaces,
  loadStudyQueue,
  rateCard,
  selectCurrentCard,
  selectPosition,
  selectTotal,
  useSessionStore,
} from '@/features/study-session';
import { RATING, RETRY_FLAG, ROUTE_PARAM, routes, type Rating } from '@/shared/config';
import { getDayCutoff, getDayStart, useGoBack } from '@/shared/lib';
import { isStreakCelebrated, markStreakCelebrated, useSettingsStore } from '@/shared/model';
import { EmptyState, Screen } from '@/shared/ui';

import { ReviewCard } from './review-card';
import { SessionHeader } from './session-header';
import { StudyFooter } from './study-footer';

const RATING_GUARD_MS = 350;

export const StudyScreen = () => {
  const { t } = useTranslation('study');
  const { t: tCommon } = useTranslation('common');
  const { t: tDeck } = useTranslation('deck');
  const router = useRouter();
  const params = useLocalSearchParams<{ deckId: string; retry?: string }>();
  const deckId = params[ROUTE_PARAM.DECK_ID];
  const isRetry = params[ROUTE_PARAM.RETRY] === RETRY_FLAG;

  const start = useSessionStore((state) => state.start);
  const reveal = useSessionStore((state) => state.reveal);
  const advance = useSessionStore((state) => state.advance);
  const current = useSessionStore(selectCurrentCard);
  const total = useSessionStore(selectTotal);
  const position = useSessionStore(selectPosition);
  const isRevealed = useSessionStore((state) => state.isRevealed);
  const shownAt = useSessionStore((state) => state.shownAt);
  const startedAt = useSessionStore((state) => state.startedAt);
  const dailyNewLimit = useSettingsStore((state) => state.dailyNewLimit);
  const dailyReviewLimit = useSettingsStore((state) => state.dailyReviewLimit);
  const { data: decks } = useDeck(deckId);

  useEffect(() => {
    const now = Date.now();
    const retryQueue = useSessionStore.getState().lapsed;

    start(
      deckId,
      isRetry
        ? retryQueue
        : loadStudyQueue({
            deckId,
            cutoff: getDayCutoff(now),
            dailyReviewLimit,
            dailyNewLimit,
          }),
      now,
    );
  }, [dailyNewLimit, dailyReviewLimit, deckId, isRetry, start]);

  const faces = useMemo(() => (current === undefined ? null : getStudyFaces(current)), [current]);

  const { data: mediaRows } = useNoteMedia(current?.note.id ?? '');

  const image = useMemo(() => {
    if (faces === null) {
      return null;
    }

    return faces.kind === CARD_FACE_KIND.OCCLUSION
      ? pickRowImageByRemoteId(mediaRows, faces.imageId)
      : pickRowImage(mediaRows);
  }, [faces, mediaRows]);

  const intervals = useMemo(
    () => (current === undefined || shownAt === null ? null : previewCard(current.card, shownAt)),
    [current, shownAt],
  );

  const handleClose = useGoBack(routes.deckDetail(deckId));

  const handleReveal = useCallback(() => {
    reveal(Date.now());
  }, [reveal]);

  const handleRate = useCallback(
    (rating: Rating) => {
      if (current === undefined) {
        return;
      }

      const now = Date.now();

      if (shownAt !== null && now - shownAt < RATING_GUARD_MS) {
        return;
      }

      const isRecorded = rateCard({
        card: current.card,
        rating,
        now,
        durationMs: shownAt === null ? 0 : now - shownAt,
      });

      if (!isRecorded) {
        Alert.alert(tCommon('error.rateFailedTitle'), tCommon('error.rateFailedDescription'), [
          { text: tCommon('actions.close'), onPress: handleClose },
        ]);
        return;
      }

      void Haptics.impactAsync(
        rating === RATING.AGAIN
          ? Haptics.ImpactFeedbackStyle.Heavy
          : Haptics.ImpactFeedbackStyle.Light,
      );

      advance(rating, now);

      if (position >= total) {
        const dayStart = getDayStart(now);

        if (isStreakCelebrated(dayStart)) {
          router.push(routes.sessionSummary(deckId));
          return;
        }

        markStreakCelebrated(dayStart);
        router.push(routes.streak(deckId));
      }
    },
    [advance, current, deckId, handleClose, position, router, shownAt, tCommon, total],
  );

  if (startedAt !== null && total === 0) {
    return (
      <Screen>
        <EmptyState
          title={t('empty.title')}
          description={t('empty.description')}
          actionLabel={tCommon('actions.back')}
          onAction={handleClose}
        />
      </Screen>
    );
  }

  if (current === undefined || faces === null || intervals === null) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <Screen
      edges={['top', 'bottom']}
      footer={
        <StudyFooter
          faces={faces}
          isRevealed={isRevealed}
          intervals={intervals}
          now={shownAt ?? 0}
          revealLabel={t('session.showAnswer')}
          onRate={handleRate}
          onReveal={handleReveal}
        />
      }
    >
      <SessionHeader
        position={position}
        total={total}
        deckTitle={decks[0]?.title ?? ''}
        isRetry={isRetry}
        onClose={handleClose}
      />

      <ReviewCard
        key={current.card.id}
        faces={faces}
        image={image}
        isRevealed={isRevealed}
        source={current.note.sources[0]}
        unavailableLabel={tDeck('occlusion.unavailable')}
        onReveal={handleReveal}
      />
    </Screen>
  );
};
