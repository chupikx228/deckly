import { useColorScheme } from 'nativewind';
import { useEffect } from 'react';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { MOTION, ERROR_GLOW_BASE, ERROR_GLOW_BLOBS } from '@/shared/config';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const VIEW_WIDTH = 100;
const VIEW_HEIGHT = 40;
const REDUCE = ReduceMotion.System;
const { ERROR_GLOW } = MOTION;

const CORE_OPACITY = 0.95;
const EDGE_OPACITY = 0;
const SWELL_FLOOR = 0.86;
const SWELL_RANGE = 0.14;

interface Blob {
  readonly color: string;
  readonly fromX: number;
  readonly toX: number;
  readonly fromY: number;
  readonly toY: number;
  readonly radius: number;
  readonly duration: number;
}

const BLOBS: readonly Blob[] = [
  {
    color: ERROR_GLOW_BLOBS[0],
    fromX: 16,
    toX: 62,
    fromY: 28,
    toY: 6,
    radius: 32,
    duration: ERROR_GLOW.DRIFT_MS,
  },
  {
    color: ERROR_GLOW_BLOBS[1],
    fromX: 82,
    toX: 34,
    fromY: 8,
    toY: 32,
    radius: 27,
    duration: Math.round(ERROR_GLOW.DRIFT_MS * 1.35),
  },
  {
    color: ERROR_GLOW_BLOBS[2],
    fromX: 50,
    toX: 92,
    fromY: 36,
    toY: 12,
    radius: 21,
    duration: ERROR_GLOW.SWELL_MS,
  },
];

const gradientId = (index: number) => `error-glow-blob-${index}`;

const GlowBlob = ({ blob, index }: { blob: Blob; index: number }) => {
  const drift = useSharedValue(0);

  useEffect(() => {
    drift.value = withRepeat(
      withSequence(
        withTiming(1, {
          duration: blob.duration,
          easing: Easing.inOut(Easing.sin),
          reduceMotion: REDUCE,
        }),
        withTiming(0, {
          duration: blob.duration,
          easing: Easing.inOut(Easing.sin),
          reduceMotion: REDUCE,
        }),
      ),
      -1,
      false,
      undefined,
      REDUCE,
    );
  }, [blob.duration, drift]);

  const animatedProps = useAnimatedProps(() => ({
    cx: blob.fromX + (blob.toX - blob.fromX) * drift.value,
    cy: blob.fromY + (blob.toY - blob.fromY) * drift.value,
    r: blob.radius * (SWELL_FLOOR + SWELL_RANGE * drift.value),
  }));

  return <AnimatedCircle animatedProps={animatedProps} fill={`url(#${gradientId(index)})`} />;
};

export const ErrorGlow = () => {
  const { colorScheme } = useColorScheme();
  const base = colorScheme === 'dark' ? ERROR_GLOW_BASE.dark : ERROR_GLOW_BASE.light;

  return (
    <Svg
      width="100%"
      height="100%"
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      preserveAspectRatio="none"
    >
      <Defs>
        {BLOBS.map((blob, index) => (
          <RadialGradient key={gradientId(index)} id={gradientId(index)}>
            <Stop offset="0" stopColor={blob.color} stopOpacity={CORE_OPACITY} />
            <Stop offset="1" stopColor={blob.color} stopOpacity={EDGE_OPACITY} />
          </RadialGradient>
        ))}
      </Defs>

      <Rect x="0" y="0" width={VIEW_WIDTH} height={VIEW_HEIGHT} fill={base} />

      {BLOBS.map((blob, index) => (
        <GlowBlob key={gradientId(index)} blob={blob} index={index} />
      ))}
    </Svg>
  );
};
