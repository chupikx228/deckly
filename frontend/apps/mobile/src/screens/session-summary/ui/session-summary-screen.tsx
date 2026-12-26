import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useCardsDueTomorrow } from '@/entities/card';
import { useDeck } from '@/entities/deck';
import { CARD_FACE_KIND, type CardFaces } from '@/entities/note';
import { GradeBreakdown } from '@/entities/review';
import {
  getStudyFaces,
  selectAccuracy,
  selectDurationMs,
  selectLapsed,
  selectReviewedCount,
  selectTally,
  toGradeTotals,
  useSessionStore,
} from '@/features/study-session';
import { ROUTE_PARAM, routes } from '@/shared/config';
import {
  describeInterval,
  formatCount,
  formatPercent,
  useDayCutoff,
  useLocale,
} from '@/shared/lib';
import { Button, Card, Screen, StatTile, Text } from '@/shared/ui';

const EMPTY_VALUE = '—';

const UNIT_KEY = {
  minutes: 'units.minutes',
  hours: 'units.hours',
  days: 'units.days',
  months: 'units.months',
  years: 'units.years',
} as const;

const facesTitle = (faces: CardFaces): string =>
  faces.kind === CARD_FACE_KIND.TEXT ? faces.question : (faces.hint ?? '');

export const SessionSummaryScreen = () => {
  const { t } = useTranslation('study');
  const { t: tCommon } = useTranslation('common');
  const router = useRouter();
  const locale = useLocale();

  const params = useLocalSearchParams<{ deckId: string }>();
  const deckId = params[ROUTE_PARAM.DECK_ID];

  const reviewed = useSessionStore(selectReviewedCount);
  const accuracy = useSessionStore(selectAccuracy);
  const durationMs = useSessionStore(selectDurationMs);
  const tally = useSessionStore(selectTally);
  const lapsed = useSessionStore(selectLapsed);
  const { data: decks } = useDeck(deckId);
  const cutoff = useDayCutoff();
  const { data: dueTomorrow } = useCardsDueTomorrow(deckId, cutoff);

  const duration = describeInterval(durationMs);
  const deckTitle = decks[0]?.title ?? '';
  const returning = dueTomorrow[0]?.total ?? 0;

  const subtitle = useMemo(() => {
    if (returning === 0) {
      return deckTitle;
    }

    const forecast = t('summary.dueTomorrow', { count: returning });

    return deckTitle === '' ? forecast : `${deckTitle}. ${forecast}`;
  }, [deckTitle, returning, t]);
  const grades = useMemo(() => toGradeTotals(tally), [tally]);
  const lapsedTitles = useMemo(
    () => lapsed.map((item) => ({ id: item.card.id, title: facesTitle(getStudyFaces(item)) })),
    [lapsed],
  );

  const handleBack = useCallback(() => {
    router.dismissTo(routes.deckDetail(deckId));
  }, [deckId, router]);

  const handleRetry = useCallback(() => {
    router.dismissTo(routes.deckDetail(deckId));
    router.push(routes.studyRetry(deckId));
  }, [deckId, router]);

  return (
    <Screen scrollable headerFade>
      <View className="gap-1">
        <Text variant="display">{t('summary.title')}</Text>
        <Text variant="body" muted>
          {subtitle}
        </Text>
      </View>

      <View className="flex-row gap-2">
        <StatTile value={formatCount(reviewed, locale)} label={t('summary.reviewedLabel')} />
        <StatTile
          value={accuracy === null ? EMPTY_VALUE : formatPercent(accuracy, locale)}
          label={t('summary.accuracyLabel')}
        />
        <StatTile
          value={
            reviewed === 0
              ? EMPTY_VALUE
              : tCommon(UNIT_KEY[duration.unit], { count: duration.count })
          }
          label={t('summary.durationLabel')}
        />
      </View>

      <GradeBreakdown title={t('summary.ratings')} grades={grades} total={reviewed} />

      {lapsedTitles.length === 0 ? null : (
        <Card>
          <Text variant="headline">{t('summary.lapsedTitle')}</Text>

          <View className="mt-3 gap-2">
            {lapsedTitles.map((item) => (
              <Text key={item.id} variant="body" numberOfLines={1}>
                {item.title}
              </Text>
            ))}
          </View>
        </Card>
      )}

      <View className="gap-1">
        <Button label={t('summary.backToDeck')} size="large" onPress={handleBack} />

        {lapsedTitles.length === 0 ? null : (
          <Button label={t('summary.retry')} variant="ghost" onPress={handleRetry} />
        )}
      </View>
    </Screen>
  );
};
