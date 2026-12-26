import { useTranslation } from 'react-i18next';
import { Pressable, View, type TextStyle } from 'react-native';

import type { GradeTotals } from '@/shared/config';
import { formatCount, useLocale } from '@/shared/lib';
import { Card, Icon, Text } from '@/shared/ui';

const TRACK_HEIGHT = 10;
const TRACK_GAP = 3;
const TRACK_RADIUS = 5;

const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

const SEGMENTS = [
  { key: 'again', color: 'bg-rating-again' },
  { key: 'hard', color: 'bg-rating-hard' },
  { key: 'good', color: 'bg-rating-good' },
  { key: 'easy', color: 'bg-rating-easy' },
] as const satisfies readonly { key: keyof GradeTotals; color: string }[];

const CHEVRON_SIZE = 14;

export interface GradeBreakdownProps {
  title: string;
  grades: GradeTotals;
  total: number;
  onSelect?: ((key: keyof GradeTotals) => void) | undefined;
  selectLabel?: ((key: keyof GradeTotals) => string) | undefined;
}

export const GradeBreakdown = ({
  title,
  grades,
  total,
  onSelect,
  selectLabel,
}: GradeBreakdownProps) => {
  const { t } = useTranslation('study');
  const locale = useLocale();

  return (
    <Card>
      <Text variant="headline">{title}</Text>

      <View className="mt-3 flex-row" style={{ gap: TRACK_GAP, height: TRACK_HEIGHT }}>
        {total === 0 ? (
          <View className="flex-1 rounded-[5px] bg-border" />
        ) : (
          SEGMENTS.filter((segment) => grades[segment.key] > 0).map((segment) => (
            <View
              key={segment.key}
              style={{ flex: grades[segment.key], borderRadius: TRACK_RADIUS }}
              className={segment.color}
            />
          ))
        )}
      </View>

      <View className="mt-3 flex-row flex-wrap">
        {SEGMENTS.map((segment) => {
          const count = grades[segment.key];
          const isOpenable = onSelect !== undefined && count > 0;

          return (
            <Pressable
              key={segment.key}
              accessibilityRole={isOpenable ? 'button' : undefined}
              accessibilityLabel={isOpenable ? selectLabel?.(segment.key) : undefined}
              disabled={!isOpenable}
              onPress={() => {
                onSelect?.(segment.key);
              }}
              className="w-1/2 flex-row items-center gap-2 py-1 pr-4"
            >
              <View className={['h-2.5 w-2.5 rounded-full', segment.color].join(' ')} />
              <Text variant="subheadline" className="flex-1">
                {t(`rating.${segment.key}`)}
              </Text>
              <Text variant="subheadline" muted style={TABULAR}>
                {formatCount(count, locale)}
              </Text>
              {isOpenable ? (
                <Icon name="chevron-forward" size={CHEVRON_SIZE} className="text-muted" />
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
};
