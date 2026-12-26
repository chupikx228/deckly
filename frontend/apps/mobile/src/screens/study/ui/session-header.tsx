import { useColorScheme } from 'nativewind';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { View, type TextStyle, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { MOTION, PROGRESS_GLOW, SCREEN_TOP_GAP } from '@/shared/config';
import { GLYPH, IconButton, Text } from '@/shared/ui';

const COUNTER: TextStyle = {
  fontVariant: ['tabular-nums'],
  minWidth: 52,
  textAlign: 'right',
};

const PERCENT = 100;
const DOT_SIZE = 7;

const TRACK_HEIGHT = 8;
const TRAIL_LENGTH = 56;
const HEAD_SIZE = 14;
const HEAD_BLUR = 14;
const TRAIL_GRADIENT_ID = 'session-progress-trail';
const TRAIL_PEAK_OPACITY = 0.9;
const HEAD_MIN_SCALE = 0.5;

const centered = (size: number): number => (TRACK_HEIGHT - size) / 2;

const TRAIL_BOX: ViewStyle = {
  position: 'absolute',
  top: 0,
  height: TRACK_HEIGHT,
  width: TRAIL_LENGTH,
};

const HEAD_BOX: ViewStyle = {
  position: 'absolute',
  top: centered(HEAD_SIZE),
  height: HEAD_SIZE,
  width: HEAD_SIZE,
  borderRadius: HEAD_SIZE / 2,
  shadowOpacity: 1,
  shadowRadius: HEAD_BLUR,
  shadowOffset: { width: 0, height: 0 },
};

export interface SessionHeaderProps {
  position: number;
  total: number;
  deckTitle: string;
  isRetry: boolean;
  onClose: () => void;
}

export const SessionHeader = ({
  position,
  total,
  deckTitle,
  isRetry,
  onClose,
}: SessionHeaderProps) => {
  const { t } = useTranslation('study');
  const { t: tCommon } = useTranslation('common');
  const { colorScheme } = useColorScheme();

  const glow = colorScheme === 'dark' ? PROGRESS_GLOW.dark : PROGRESS_GLOW.light;
  const percent = total === 0 ? 0 : Math.round((position / total) * PERCENT);
  const progressLabel = t('session.progress', { current: position, total });

  const fill = useDerivedValue(() => withTiming(percent, { duration: MOTION.PROGRESS_MS }));
  const heat = useSharedValue(0);

  useEffect(() => {
    heat.value = withSequence(
      withTiming(1, { duration: MOTION.PROGRESS_GLOW_IN_MS }),
      withTiming(0, { duration: MOTION.PROGRESS_GLOW_OUT_MS }),
    );
  }, [heat, percent]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.value}%` }));

  const trailStyle = useAnimatedStyle(() => ({
    left: `${fill.value}%`,
    opacity: heat.value,
    transform: [{ translateX: -TRAIL_LENGTH }],
  }));

  const headStyle = useAnimatedStyle(() => ({
    left: `${fill.value}%`,
    opacity: heat.value,
    transform: [
      { translateX: -HEAD_SIZE / 2 },
      { scale: HEAD_MIN_SCALE + heat.value * (1 - HEAD_MIN_SCALE) },
    ],
  }));

  return (
    <View style={{ marginBottom: SCREEN_TOP_GAP.STUDY }}>
      <View className="flex-row items-center gap-3.5 py-2">
        <IconButton
          glyph={GLYPH.CLOSE}
          surface="glass"
          accessibilityLabel={tCommon('actions.close')}
          onPress={onClose}
        />

        <View
          accessibilityRole="progressbar"
          accessibilityLabel={progressLabel}
          className="flex-1"
          style={{ height: TRACK_HEIGHT }}
        >
          <View className="absolute inset-0 overflow-hidden rounded-full bg-primary-soft">
            <Animated.View className="h-full rounded-full bg-primary" style={fillStyle} />

            <Animated.View pointerEvents="none" style={[TRAIL_BOX, trailStyle]}>
              <Svg width="100%" height="100%">
                <Defs>
                  <LinearGradient id={TRAIL_GRADIENT_ID} x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor={glow} stopOpacity={0} />
                    <Stop offset="1" stopColor={glow} stopOpacity={TRAIL_PEAK_OPACITY} />
                  </LinearGradient>
                </Defs>
                <Rect
                  x="0"
                  y="0"
                  width="100%"
                  height="100%"
                  rx={TRACK_HEIGHT / 2}
                  fill={`url(#${TRAIL_GRADIENT_ID})`}
                />
              </Svg>
            </Animated.View>
          </View>

          <Animated.View
            pointerEvents="none"
            style={[HEAD_BOX, { backgroundColor: glow, shadowColor: glow }, headStyle]}
          />
        </View>

        <Text variant="subheadline" muted style={COUNTER}>
          {progressLabel}
        </Text>
      </View>

      <View className="flex-row items-center gap-1.5 px-1 pb-3 pt-4">
        {isRetry ? (
          <View
            style={{ height: DOT_SIZE, width: DOT_SIZE }}
            className="rounded-full bg-rating-again"
          />
        ) : null}

        <Text variant="label" muted className="flex-1" numberOfLines={1}>
          {isRetry ? t('session.retryDeck', { title: deckTitle }) : deckTitle}
        </Text>
      </View>
    </View>
  );
};
