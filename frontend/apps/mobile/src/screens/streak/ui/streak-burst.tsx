import { View } from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { STREAK_FLAME } from '@/shared/config';

import { STREAK_BURST, type StreakBurst as StreakBurstKind } from '../model/streak-variant';

const FIELD = 300;
const CENTER = FIELD / 2;

const RING_START_RADIUS = 24;
const RING_END_RADIUS = 128;
const RING_STROKE = 4;
const RING_SPIN_DEG = 150;
const RING_TRAIL = 0.28;
const RING_TRAIL_OPACITY = 0.5;

const RAY_COUNT = 14;
const RAY_INNER = 36;
const RAY_OUTER = 128;
const RAY_WIDTH = 6;
const RAY_SPIN_DEG = 45;

const SPARK_COUNT = 18;
const SPARK_START = 28;
const SPARK_END = 140;
const SPARK_SIZE = 8;
const SPARK_FADE_FROM = 0.45;

const FULL_TURN = 360;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const rayPath = (index: number): string => {
  const angle = (index / RAY_COUNT) * FULL_TURN * (Math.PI / 180);
  const dx = Math.sin(angle);
  const dy = -Math.cos(angle);

  return `M${CENTER + dx * RAY_INNER} ${CENTER + dy * RAY_INNER}L${CENTER + dx * RAY_OUTER} ${
    CENTER + dy * RAY_OUTER
  }`;
};

const RingBurst = ({ progress }: { progress: SharedValue<number> }) => {
  const circleProps = useAnimatedProps(() => ({
    r: RING_START_RADIUS + (RING_END_RADIUS - RING_START_RADIUS) * progress.value,
    opacity: Math.max(1 - progress.value, 0),
  }));

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${progress.value * RING_SPIN_DEG}deg` }],
  }));

  const trailProps = useAnimatedProps(() => {
    const trail = Math.max(progress.value - RING_TRAIL, 0) / (1 - RING_TRAIL);

    return {
      r: RING_START_RADIUS + (RING_END_RADIUS - RING_START_RADIUS) * trail,
      opacity: Math.max(1 - trail, 0) * RING_TRAIL_OPACITY,
    };
  });

  return (
    <Animated.View style={spinStyle}>
      <Svg width={FIELD} height={FIELD}>
        <AnimatedCircle
          cx={CENTER}
          cy={CENTER}
          fill="none"
          stroke={STREAK_FLAME.to}
          strokeWidth={RING_STROKE}
          animatedProps={trailProps}
        />
        <AnimatedCircle
          cx={CENTER}
          cy={CENTER}
          fill="none"
          stroke={STREAK_FLAME.from}
          strokeWidth={RING_STROKE}
          animatedProps={circleProps}
        />
      </Svg>
    </Animated.View>
  );
};

const RaysBurst = ({ progress }: { progress: SharedValue<number> }) => {
  const style = useAnimatedStyle(() => ({
    opacity: Math.max(1 - progress.value, 0),
    transform: [
      { scale: 0.4 + progress.value * 0.8 },
      { rotate: `${progress.value * RAY_SPIN_DEG}deg` },
    ],
  }));

  return (
    <Animated.View style={style}>
      <Svg width={FIELD} height={FIELD}>
        {Array.from({ length: RAY_COUNT }, (_, index) => (
          <Path
            key={rayPath(index)}
            d={rayPath(index)}
            stroke={STREAK_FLAME.from}
            strokeWidth={RAY_WIDTH}
            strokeLinecap="round"
          />
        ))}
      </Svg>
    </Animated.View>
  );
};

const Spark = ({ progress, index }: { progress: SharedValue<number>; index: number }) => {
  const angle = (index / SPARK_COUNT) * FULL_TURN * (Math.PI / 180);
  const dx = Math.sin(angle);
  const dy = -Math.cos(angle);
  const reach = SPARK_END - (index % 4) * 22;

  const style = useAnimatedStyle(() => {
    const travel = SPARK_START + (reach - SPARK_START) * progress.value;

    return {
      opacity: progress.value < SPARK_FADE_FROM ? 1 : Math.max(1 - progress.value, 0),
      transform: [
        { translateX: dx * travel },
        { translateY: dy * travel },
        { scale: Math.max(1 - progress.value * 0.6, 0) },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          height: SPARK_SIZE,
          width: SPARK_SIZE,
          borderRadius: SPARK_SIZE / 2,
          backgroundColor: STREAK_FLAME.from,
        },
        style,
      ]}
    />
  );
};

const SparksBurst = ({ progress }: { progress: SharedValue<number> }) => (
  <View style={{ height: FIELD, width: FIELD }} className="items-center justify-center">
    {Array.from({ length: SPARK_COUNT }, (_, index) => (
      <Spark key={index} progress={progress} index={index} />
    ))}
  </View>
);

export interface StreakBurstProps {
  progress: SharedValue<number>;
  kind: StreakBurstKind;
}

export const StreakBurst = ({ progress, kind }: StreakBurstProps) => (
  <View
    pointerEvents="none"
    style={{ position: 'absolute', height: FIELD, width: FIELD }}
    className="items-center justify-center"
  >
    {kind === STREAK_BURST.RING ? <RingBurst progress={progress} /> : null}
    {kind === STREAK_BURST.RAYS ? <RaysBurst progress={progress} /> : null}
    {kind === STREAK_BURST.SPARKS ? <SparksBurst progress={progress} /> : null}
  </View>
);
