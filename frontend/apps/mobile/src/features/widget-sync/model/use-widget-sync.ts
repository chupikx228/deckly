import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useCardsDueTomorrowTotal } from '@/entities/card';
import { useBuildingThreads } from '@/entities/chat';
import { useDeckSummaries } from '@/entities/deck';
import { useReviewHistory } from '@/entities/review';
import {
  getDayStart,
  isWidgetBridgeSupported,
  toDayKey,
  useDayCutoff,
  writeWidgetSnapshot,
} from '@/shared/lib';
import { useDailyLimits } from '@/shared/model';

import { buildWidgetFacts, widgetFeaturedDue, type WidgetSnapshot } from './widget-snapshot';

const HISTORY_LIMIT = 500;

export const useWidgetSync = (): void => {
  const { t } = useTranslation('widget');
  const cutoff = useDayCutoff();
  const limits = useDailyLimits();

  const { data: summaries } = useDeckSummaries(cutoff, limits);
  const { data: history } = useReviewHistory(getDayStart(cutoff - 1), HISTORY_LIMIT);
  const { data: tomorrow } = useCardsDueTomorrowTotal(cutoff);
  const { data: building } = useBuildingThreads();

  const facts = useMemo(() => {
    const dayKey = toDayKey(cutoff - 1);

    return buildWidgetFacts({
      summaries,
      reviewedToday: history.filter((entry) => entry.dayKey === dayKey).length,
      tomorrow: tomorrow[0]?.total ?? 0,
      building,
    });
  }, [summaries, history, tomorrow, building, cutoff]);

  const payload = useMemo(() => {
    const snapshot: WidgetSnapshot = {
      ...facts,
      labels: {
        today: t('today'),
        toReview: t('toReview'),
        already: t('already', { count: facts.reviewedToday }),
        study: t('study'),
        dueList: t('dueList'),
        total: t('total', { count: facts.due }),
        allDone: t('allDone'),
        tomorrow: t('tomorrow', { count: facts.tomorrow }),
        building: t('building'),
        featuredDue: t('featuredDue', { count: widgetFeaturedDue(facts) }),
      },
    };

    return JSON.stringify(snapshot);
  }, [facts, t]);

  useEffect(() => {
    if (!isWidgetBridgeSupported) {
      return;
    }

    writeWidgetSnapshot(payload);
  }, [payload]);
};
