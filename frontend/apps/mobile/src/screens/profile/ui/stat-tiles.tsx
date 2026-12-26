import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { formatCount, formatPercent, useLocale } from '@/shared/lib';
import { StatTile } from '@/shared/ui';

const EMPTY_VALUE = '—';

export interface StatTilesProps {
  reviewedToday: number;
  firstTryRatio: number | null;
  todayMinutes: number;
}

export const StatTiles = ({ reviewedToday, firstTryRatio, todayMinutes }: StatTilesProps) => {
  const { t } = useTranslation('profile');
  const locale = useLocale();

  return (
    <View className="flex-row gap-2">
      <StatTile value={formatCount(reviewedToday, locale)} label={t('stats.reviewedTodayLabel')} />
      <StatTile
        value={firstTryRatio === null ? EMPTY_VALUE : formatPercent(firstTryRatio, locale)}
        label={firstTryRatio === null ? t('stats.firstTryEmpty') : t('stats.firstTryLabel')}
        isEmpty={firstTryRatio === null}
      />
      <StatTile
        value={t('stats.minutesValue', { count: todayMinutes })}
        label={t('stats.timeTodayLabel')}
      />
    </View>
  );
};
