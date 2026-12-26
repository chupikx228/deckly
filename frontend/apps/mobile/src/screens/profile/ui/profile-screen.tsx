import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useDeckSummaries } from '@/entities/deck';
import { GradeBreakdown, useReviewHistory } from '@/entities/review';
import { RATING, routes, SCREEN_TOP_GAP, type GradeTotals, type Rating } from '@/shared/config';
import { formatDayTitle, toDayKey, useDayCutoff, useLocale } from '@/shared/lib';
import { useDailyLimits } from '@/shared/model';
import { GLYPH, ICON_BUTTON_DIAMETER, IconButton, Screen, Text } from '@/shared/ui';

import { GRADE_TONE, toDayRows, toGradeRows } from '../model/breakdown-view';
import { buildProgressStats } from '../model/progress-stats';
import { breakdownByDay, breakdownByRating, decksById } from '../model/review-groups';

import { DeckBreakdownSheet, type BreakdownRowView } from './deck-breakdown-sheet';
import { StatTiles } from './stat-tiles';
import { WeekChart } from './week-chart';

const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_DAYS = 365;
const HISTORY_LIMIT = 5000;

const RATING_OF: Readonly<Record<keyof GradeTotals, Rating>> = {
  again: RATING.AGAIN,
  hard: RATING.HARD,
  good: RATING.GOOD,
  easy: RATING.EASY,
};

interface SheetState {
  readonly title: string;
  readonly subtitle: string;
  readonly hint: string | null;
  readonly rows: readonly BreakdownRowView[];
  readonly missingLabel: string | null;
}

export const ProfileScreen = () => {
  const { t } = useTranslation('profile');
  const router = useRouter();
  const locale = useLocale();
  const cutoff = useDayCutoff();
  const limits = useDailyLimits();
  const now = cutoff - 1;
  const [sheet, setSheet] = useState<SheetState | null>(null);

  const { data } = useReviewHistory(cutoff - HISTORY_DAYS * DAY_MS, HISTORY_LIMIT);
  const { data: decks } = useDeckSummaries(cutoff, limits);
  const stats = useMemo(() => buildProgressStats(data, now), [data, now]);
  const known = useMemo(() => decksById(decks), [decks]);
  const weekStart = stats.days[0]?.dayStart ?? now;

  const toMissing = useCallback(
    (missing: number): string | null =>
      missing > 0 ? t('breakdown.missing', { count: missing }) : null,
    [t],
  );

  const openDay = useCallback(
    (dayStart: number) => {
      const breakdown = breakdownByDay(data, known, toDayKey(dayStart));

      setSheet({
        title: formatDayTitle(dayStart, locale),
        subtitle: t('breakdown.dayTotal', {
          cards: breakdown.count,
          minutes: breakdown.minutes,
        }),
        hint: null,
        rows: toDayRows(breakdown, t),
        missingLabel: toMissing(breakdown.missing),
      });
    },
    [data, known, locale, t, toMissing],
  );

  const openGrade = useCallback(
    (key: keyof GradeTotals) => {
      const rating = RATING_OF[key];
      const breakdown = breakdownByRating(data, known, rating, weekStart);

      setSheet({
        title: t(`breakdown.grade.${key}`),
        subtitle: t('breakdown.weekTotal', { count: breakdown.count }),
        hint: breakdown.rows.length > 1 ? t('breakdown.worstFirst') : null,
        rows: toGradeRows(breakdown, GRADE_TONE[key], t),
        missingLabel: toMissing(breakdown.missing),
      });
    },
    [data, known, t, toMissing, weekStart],
  );

  const closeSheet = useCallback(() => {
    setSheet(null);
  }, []);

  const openDeck = useCallback(
    (deckId: string) => {
      setSheet(null);
      router.push(routes.deckDetail(deckId));
    },
    [router],
  );

  const handleOpenSettings = useCallback(() => {
    router.push(routes.settings());
  }, [router]);

  const dayLabel = useCallback(
    (dayStart: number) => t('breakdown.openDay', { day: formatDayTitle(dayStart, locale) }),
    [locale, t],
  );

  const gradeLabel = useCallback(
    (key: keyof GradeTotals) => t('breakdown.openGrade', { grade: t(`breakdown.grade.${key}`) }),
    [t],
  );

  return (
    <>
      <Screen scrollable headerFade underTabBar className="gap-3" topGap={SCREEN_TOP_GAP.PROGRESS}>
        <View
          className="flex-row items-center justify-between"
          style={{ minHeight: ICON_BUTTON_DIAMETER }}
        >
          <Text variant="display">{t('stats.title')}</Text>

          <IconButton
            glyph={GLYPH.SETTINGS}
            surface="glass"
            accessibilityLabel={t('settings.title')}
            onPress={handleOpenSettings}
          />
        </View>

        <WeekChart
          days={stats.days}
          peakCount={stats.peakCount}
          streakDays={stats.streakDays}
          onSelectDay={openDay}
          selectLabel={dayLabel}
        />

        <StatTiles
          reviewedToday={stats.reviewedToday}
          firstTryRatio={stats.firstTryRatio}
          todayMinutes={stats.todayMinutes}
        />

        <GradeBreakdown
          title={t('stats.weekRatings')}
          grades={stats.grades}
          total={stats.gradeTotal}
          onSelect={openGrade}
          selectLabel={gradeLabel}
        />
      </Screen>

      {sheet === null ? null : (
        <DeckBreakdownSheet
          visible
          title={sheet.title}
          subtitle={sheet.subtitle}
          hint={sheet.hint}
          rows={sheet.rows}
          missingLabel={sheet.missingLabel}
          closeLabel={t('breakdown.close')}
          onClose={closeSheet}
          onOpenDeck={openDeck}
        />
      )}
    </>
  );
};
