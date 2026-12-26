import { useColorScheme } from 'nativewind';
import { useEffect } from 'react';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

import { MOTION, STREAK_DORMANT, STREAK_FLAME } from '@/shared/config';

const GRADIENT_ID = 'streak-flame';
const GLOW_ID = 'streak-glow';

const OUTER_PATH =
  'M12 2.6c3.4 3.1 5.6 6 5.6 9.4a5.6 5.6 0 1 1-11.2 0c0-1.9.7-3.5 1.9-4.9.1 1.3.7 2.3 1.7 2.8.3-2.7 1-5 2-7.3z';
const INNER_PATH = 'M12 11.4c1.5 1.6 2.3 2.8 2.3 4.1a2.3 2.3 0 1 1-4.6 0c0-1.3.8-2.5 2.3-4.1z';

const DORMANT_SCALE = 0.82;
const LIT_SCALE = 1;
const INNER_LIGHT = '#FFFFFF';
const INNER_DIM_OPACITY = 0.45;

const GLOW_SPREAD = 2.1;
const GLOW_OPACITY = 0.45;
const GLOW_PULSE = 0.2;
const GLOW_SWELL = 0.12;

const SWAY_DEG = 5;
const LICK_SCALE_Y = 0.08;
const LICK_SCALE_X = 0.04;
const PIVOT_RATIO = 0.42;

const { STREAK } = MOTION;
const REDUCE = ReduceMotion.System;

const loop = (duration: number, delay: number) =>
  withDelay(
    delay,
    withRepeat(
      withSequence(
        withTiming(1, { duration, easing: Easing.inOut(Easing.quad), reduceMotion: REDUCE }),
        withTiming(-1, {
          duration: duration * 2,
          easing: Easing.inOut(Easing.quad),
          reduceMotion: REDUCE,
        }),
        withTiming(0, { duration, easing: Easing.inOut(Easing.quad), reduceMotion: REDUCE }),
      ),
      -1,
      false,
      undefined,
      REDUCE,
    ),
  );

export interface StreakFlameProps {
  progress: SharedValue<number>;
  size: number;
}

export const StreakFlame = ({ progress, size }: StreakFlameProps) => {
  const { colorScheme } = useColorScheme();
  const dormant = colorScheme === 'dark' ? STREAK_DORMANT.dark : STREAK_DORMANT.light;

  const sway = useSharedValue(0);
  const lick = useSharedValue(0);

  const glowSize = size * GLOW_SPREAD;
  const pivot = size * PIVOT_RATIO;

  useEffect(() => {
    sway.value = loop(STREAK.IDLE_SWAY_MS, STREAK.FLAME_DELAY_MS);
    lick.value = loop(STREAK.IDLE_LICK_MS, STREAK.FLAME_DELAY_MS);
  }, [lick, sway]);

  const containerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: DORMANT_SCALE + (LIT_SCALE - DORMANT_SCALE) * progress.value }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    opacity: progress.value * (GLOW_OPACITY + GLOW_PULSE * lick.value),
    transform: [{ scale: 1 + GLOW_SWELL * lick.value }],
  }));

  const dormantStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));

  const litStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: pivot },
      { rotate: `${sway.value * SWAY_DEG}deg` },
      { scaleY: 1 + LICK_SCALE_Y * lick.value },
      { scaleX: 1 - LICK_SCALE_X * lick.value },
      { translateY: -pivot },
    ],
  }));

  return (
    <Animated.View style={[{ height: size, width: size }, containerStyle]}>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            height: glowSize,
            width: glowSize,
            top: (size - glowSize) / 2,
            left: (size - glowSize) / 2,
          },
          glowStyle,
        ]}
      >
        <Svg width={glowSize} height={glowSize}>
          <Defs>
            <RadialGradient id={GLOW_ID} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={STREAK_FLAME.from} stopOpacity={1} />
              <Stop offset="0.55" stopColor={STREAK_FLAME.to} stopOpacity={0.35} />
              <Stop offset="1" stopColor={STREAK_FLAME.to} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={glowSize / 2} cy={glowSize / 2} r={glowSize / 2} fill={`url(#${GLOW_ID})`} />
        </Svg>
      </Animated.View>

      <Animated.View style={[{ position: 'absolute', height: size, width: size }, dormantStyle]}>
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d={OUTER_PATH} fill={dormant} />
          <Path d={INNER_PATH} fill={INNER_LIGHT} opacity={INNER_DIM_OPACITY} />
        </Svg>
      </Animated.View>

      <Animated.View style={[{ position: 'absolute', height: size, width: size }, litStyle]}>
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Defs>
            <LinearGradient id={GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={STREAK_FLAME.from} />
              <Stop offset="1" stopColor={STREAK_FLAME.to} />
            </LinearGradient>
          </Defs>
          <Path d={OUTER_PATH} fill={`url(#${GRADIENT_ID})`} />
          <Path d={INNER_PATH} fill={INNER_LIGHT} />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
};
