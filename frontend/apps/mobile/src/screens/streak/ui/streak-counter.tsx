import { useColorScheme } from 'nativewind';
import { View, type TextStyle } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { STREAK_DORMANT } from '@/shared/config';
import { Text } from '@/shared/ui';

import { STREAK_COUNTER, type StreakCounter as StreakCounterKind } from '../model/streak-variant';

const DIGIT_HEIGHT = 58;
const DIGIT_SIZE = 52;
const DIGIT_LINE_HEIGHT = 58;
const OVERSHOOT_SCALE = 0.08;
const SPRING_FROM_SCALE = 0.4;

const DIGIT_STYLE: TextStyle = {
  fontSize: DIGIT_SIZE,
  lineHeight: DIGIT_LINE_HEIGHT,
  fontVariant: ['tabular-nums'],
};

const clamp = (value: number): number => {
  'worklet';

  return Math.min(Math.max(value, 0), 1);
};

export interface StreakCounterProps {
  progress: SharedValue<number>;
  previous: string;
  current: string;
  kind: StreakCounterKind;
  tone: string;
}

const Ticker = ({ progress, previous, current, tone }: Omit<StreakCounterProps, 'kind'>) => {
  const { colorScheme } = useColorScheme();
  const dormant = colorScheme === 'dark' ? STREAK_DORMANT.dark : STREAK_DORMANT.light;

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: -DIGIT_HEIGHT * clamp(progress.value) },
      { scale: 1 + (progress.value - clamp(progress.value)) * OVERSHOOT_SCALE },
    ],
  }));

  return (
    <View style={{ height: DIGIT_HEIGHT, overflow: 'hidden' }}>
      <Animated.View style={style}>
        <Text style={[DIGIT_STYLE, { color: dormant }]} className="font-bold">
          {previous}
        </Text>
        <Text style={[DIGIT_STYLE, { color: tone }]} className="font-bold">
          {current}
        </Text>
      </Animated.View>
    </View>
  );
};

const Swap = ({ progress, previous, current, tone }: Omit<StreakCounterProps, 'kind'>) => {
  const { colorScheme } = useColorScheme();
  const dormant = colorScheme === 'dark' ? STREAK_DORMANT.dark : STREAK_DORMANT.light;

  const previousStyle = useAnimatedStyle(() => ({ opacity: 1 - clamp(progress.value) }));

  const currentStyle = useAnimatedStyle(() => ({
    opacity: clamp(progress.value),
    transform: [{ scale: SPRING_FROM_SCALE + (1 - SPRING_FROM_SCALE) * progress.value }],
  }));

  return (
    <View style={{ height: DIGIT_HEIGHT }} className="items-center justify-center">
      <Animated.View style={[{ position: 'absolute' }, previousStyle]}>
        <Text style={[DIGIT_STYLE, { color: dormant }]} className="font-bold">
          {previous}
        </Text>
      </Animated.View>

      <Animated.View style={[{ position: 'absolute' }, currentStyle]}>
        <Text style={[DIGIT_STYLE, { color: tone }]} className="font-bold">
          {current}
        </Text>
      </Animated.View>
    </View>
  );
};

export const StreakCounter = ({ kind, ...rest }: StreakCounterProps) =>
  kind === STREAK_COUNTER.TICKER ? <Ticker {...rest} /> : <Swap {...rest} />;
