import { useTranslation } from 'react-i18next';
import { Pressable, View, type TextStyle } from 'react-native';

import { formatCount, formatWeekday, useLocale } from '@/shared/lib';
import { Card, Text } from '@/shared/ui';

import type { ProgressDay } from '../model/progress-stats';
import { toBarHeight } from '../model/week-bars';

const CHART_HEIGHT = 124;
const COLUMN_GAP = 10;
const BAR_RADIUS = 8;
const STACK_GAP = 6;

const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

const barClass = (day: ProgressDay): string => {
  if (day.count === 0) {
    return 'bg-border';
  }

  return day.isToday ? 'bg-primary' : 'bg-primary/25';
};

export interface WeekChartProps {
  days: readonly ProgressDay[];
  peakCount: number;
  streakDays: number;
  onSelectDay?: ((dayStart: number) => void) | undefined;
  selectLabel?: ((dayStart: number) => string) | undefined;
}

export const WeekChart = ({
  days,
  peakCount,
  streakDays,
  onSelectDay,
  selectLabel,
}: WeekChartProps) => {
  const { t } = useTranslation('profile');
  const locale = useLocale();

  return (
    <Card>
      <View className="flex-row items-baseline justify-between">
        <Text variant="headline">{t('stats.thisWeek')}</Text>

        {streakDays === 0 ? null : (
          <Text variant="label" className="font-semibold text-primary">
            {t('stats.streak', { count: streakDays })}
          </Text>
        )}
      </View>

      <View
        className="mt-3.5 flex-row items-end"
        style={{ gap: COLUMN_GAP, minHeight: CHART_HEIGHT }}
      >
        {days.map((day) => {
          const isOpenable = onSelectDay !== undefined && day.count > 0;

          return (
            <Pressable
              key={day.dayStart}
              accessibilityRole={isOpenable ? 'button' : undefined}
              accessibilityLabel={isOpenable ? selectLabel?.(day.dayStart) : undefined}
              disabled={!isOpenable}
              onPress={() => {
                onSelectDay?.(day.dayStart);
              }}
              className="flex-1 items-center"
              style={{ gap: STACK_GAP }}
            >
              <Text
                variant="caption"
                style={TABULAR}
                className={day.isToday ? 'text-foreground' : 'text-muted'}
              >
                {formatCount(day.count, locale)}
              </Text>

              <View
                style={{ height: toBarHeight(day.count, peakCount), borderRadius: BAR_RADIUS }}
                className={['w-full', barClass(day)].join(' ')}
              />

              <Text
                variant="caption"
                className={day.isToday ? 'font-semibold text-foreground' : 'text-muted'}
              >
                {formatWeekday(day.dayStart, locale)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
};
