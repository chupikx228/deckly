import { useColorScheme } from 'nativewind';
import { View } from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { PROGRESS_GLOW, PULL_RING_TRACK } from '@/shared/config';
import { GLYPH, Text, VectorIcon } from '@/shared/ui';

const RING_SIZE = 30;
const RING_STROKE = 2.5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
const RING_CENTER = RING_SIZE / 2;
const QUARTER_TURN = -90;
const ICON_SIZE = 16;
const ICON_STROKE = 2;
const LABEL_GAP = 6;
const LIFT = 10;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface PullNewChatProps {
  progress: SharedValue<number>;
  armScale: SharedValue<number>;
  label: string;
}

export const PullNewChat = ({ progress, armScale, label }: PullNewChatProps) => {
  const { colorScheme } = useColorScheme();

  const accent = colorScheme === 'dark' ? PROGRESS_GLOW.dark : PROGRESS_GLOW.light;
  const track = colorScheme === 'dark' ? PULL_RING_TRACK.dark : PULL_RING_TRACK.light;

  const containerStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * LIFT }],
  }));

  const arcProps = useAnimatedProps(() => ({
    strokeDashoffset: RING_LENGTH * (1 - progress.value),
  }));

  const ringStyle = useAnimatedStyle(() => ({ opacity: 1 - armScale.value }));

  const buttonStyle = useAnimatedStyle(() => ({
    opacity: armScale.value,
    transform: [{ scale: armScale.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      className="items-center"
      style={[{ gap: LABEL_GAP }, containerStyle]}
    >
      <View style={{ height: RING_SIZE, width: RING_SIZE }}>
        <Animated.View style={ringStyle}>
          <Svg width={RING_SIZE} height={RING_SIZE}>
            <Circle
              cx={RING_CENTER}
              cy={RING_CENTER}
              r={RING_RADIUS}
              stroke={track}
              strokeWidth={RING_STROKE}
              fill="none"
            />
            <AnimatedCircle
              cx={RING_CENTER}
              cy={RING_CENTER}
              r={RING_RADIUS}
              stroke={accent}
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              strokeDasharray={RING_LENGTH}
              fill="none"
              originX={RING_CENTER}
              originY={RING_CENTER}
              rotation={QUARTER_TURN}
              animatedProps={arcProps}
            />
          </Svg>
        </Animated.View>

        <Animated.View
          className="absolute inset-0 items-center justify-center rounded-full bg-primary"
          style={buttonStyle}
        >
          <VectorIcon
            glyph={GLYPH.NEW_CHAT}
            size={ICON_SIZE}
            strokeWidth={ICON_STROKE}
            className="text-primary-foreground"
          />
        </Animated.View>
      </View>

      <Text variant="caption">{label}</Text>
    </Animated.View>
  );
};
