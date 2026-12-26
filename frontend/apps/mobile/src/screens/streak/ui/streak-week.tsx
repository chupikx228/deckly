import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { STREAK_FLAME } from '@/shared/config';
import { formatWeekday, useLocale, type StreakDay } from '@/shared/lib';
import { Text } from '@/shared/ui';

import { STREAK_WEEK_STYLE, type StreakWeekStyle } from '../model/streak-variant';

const DOT_SIZE = 26;
const CHECK_SIZE = 14;
const CHECK_STROKE = 2.4;
const CHECK_PATH = 'm4 8.4 3 3 6-6.4';
const BAR_HEIGHT = 8;
const BAR_RADIUS = 4;
const KNOB_SIZE = 16;
const RISE = 10;
const COLUMN_GAP = 6;

const CHECK_VIEWBOX = '0 0 17 14';

const clamp = (value: number): number => {
  'worklet';

  return Math.min(Math.max(value, 0), 1);
};

const useDayEntrance = (progress: SharedValue<number>, index: number, count: number) =>
  useAnimatedStyle(() => {
    const step = clamp(progress.value * (count + 1) - index);

    return { opacity: step, transform: [{ translateY: (1 - step) * RISE }] };
  });

interface DayLabelsProps {
  days: readonly StreakDay[];
  progress: SharedValue<number>;
  tone: string;
  mutedTone: string;
}

const DayLabel = ({
  day,
  index,
  count,
  progress,
  tone,
  mutedTone,
}: {
  day: StreakDay;
  index: number;
  count: number;
  progress: SharedValue<number>;
  tone: string;
  mutedTone: string;
}) => {
  const { t } = useTranslation('streak');
  const locale = useLocale();
  const style = useDayEntrance(progress, index, count);
  const weekday = formatWeekday(day.dayStart, locale);

  return (
    <Animated.View
      accessible
      accessibilityLabel={t(day.isDone ? 'weekday.done' : 'weekday.pending', { day: weekday })}
      className="flex-1 items-center"
      style={style}
    >
      <Text variant="caption" style={{ color: day.isToday ? tone : mutedTone }}>
        {weekday}
      </Text>
    </Animated.View>
  );
};

const DayLabels = ({ days, progress, tone, mutedTone }: DayLabelsProps) => (
  <View className="flex-row" style={{ gap: COLUMN_GAP }}>
    {days.map((day, index) => (
      <DayLabel
        key={day.dayStart}
        day={day}
        index={index}
        count={days.length}
        progress={progress}
        tone={tone}
        mutedTone={mutedTone}
      />
    ))}
  </View>
);

const DayCheck = ({
  day,
  index,
  count,
  progress,
  trackTone,
}: {
  day: StreakDay;
  index: number;
  count: number;
  progress: SharedValue<number>;
  trackTone: string;
}) => {
  const style = useDayEntrance(progress, index, count);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="flex-1 items-center"
      style={style}
    >
      <View
        style={{
          height: DOT_SIZE,
          width: DOT_SIZE,
          borderRadius: DOT_SIZE / 2,
          backgroundColor: day.isDone ? STREAK_FLAME.to : trackTone,
        }}
        className="items-center justify-center"
      >
        {day.isDone ? (
          <Svg width={CHECK_SIZE} height={CHECK_SIZE} viewBox={CHECK_VIEWBOX} fill="none">
            <Path
              d={CHECK_PATH}
              stroke="#FFFFFF"
              strokeWidth={CHECK_STROKE}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        ) : null}
      </View>
    </Animated.View>
  );
};

const BarSegment = ({
  index,
  count,
  progress,
}: {
  index: number;
  count: number;
  progress: SharedValue<number>;
}) => {
  const style = useAnimatedStyle(() => ({ opacity: clamp(progress.value * (count + 1) - index) }));

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: `${(index / count) * 100}%`,
          width: `${(1 / count) * 100}%`,
          height: BAR_HEIGHT,
          borderRadius: BAR_RADIUS,
          backgroundColor: STREAK_FLAME.to,
        },
        style,
      ]}
    />
  );
};

const WeekBar = ({
  days,
  progress,
  trackTone,
}: {
  days: readonly StreakDay[];
  progress: SharedValue<number>;
  trackTone: string;
}) => {
  const count = days.length;
  const todayIndex = days.findIndex((day) => day.isToday);
  const knobRatio = todayIndex === -1 ? 1 : (todayIndex + 1) / count;

  const knobStyle = useAnimatedStyle(() => ({
    opacity: clamp(progress.value * (count + 1) - todayIndex),
  }));

  return (
    <View
      style={{ height: BAR_HEIGHT, borderRadius: BAR_RADIUS, backgroundColor: trackTone }}
      className="justify-center"
    >
      {days.map((day, index) =>
        day.isDone ? (
          <BarSegment key={day.dayStart} index={index} count={count} progress={progress} />
        ) : null,
      )}

      <Animated.View
        style={[
          {
            position: 'absolute',
            left: `${knobRatio * 100}%`,
            height: KNOB_SIZE,
            width: KNOB_SIZE,
            marginLeft: -KNOB_SIZE,
            borderRadius: KNOB_SIZE / 2,
            backgroundColor: STREAK_FLAME.from,
          },
          knobStyle,
        ]}
      />
    </View>
  );
};

export interface StreakWeekProps {
  days: readonly StreakDay[];
  progress: SharedValue<number>;
  kind: StreakWeekStyle;
  tone: string;
  mutedTone: string;
  trackTone: string;
}

export const StreakWeek = ({
  days,
  progress,
  kind,
  tone,
  mutedTone,
  trackTone,
}: StreakWeekProps) => (
  <View className="gap-2">
    <DayLabels days={days} progress={progress} tone={tone} mutedTone={mutedTone} />

    {kind === STREAK_WEEK_STYLE.BAR ? (
      <WeekBar days={days} progress={progress} trackTone={trackTone} />
    ) : (
      <View className="flex-row" style={{ gap: COLUMN_GAP }}>
        {days.map((day, index) => (
          <DayCheck
            key={day.dayStart}
            day={day}
            index={index}
            count={days.length}
            progress={progress}
            trackTone={trackTone}
          />
        ))}
      </View>
    )}
  </View>
);
