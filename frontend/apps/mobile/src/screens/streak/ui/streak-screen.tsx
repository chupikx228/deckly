import { useLocalSearchParams, useRouter } from 'expo-router';
import { useColorScheme } from 'nativewind';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { buildStreakState, useReviewHistory } from '@/entities/review';
import {
  ROUTE_PARAM,
  routes,
  STREAK_FLOOD,
  STREAK_FLOOD_TEXT,
  STREAK_FLOOD_TRACK,
  STREAK_TEXT,
  STREAK_TRACK,
} from '@/shared/config';
import { formatCount, useDayCutoff, useLocale } from '@/shared/lib';
import { Button, Screen, Text } from '@/shared/ui';

import { STREAK_BACKGROUND, resolveStreakVariant } from '../model/streak-variant';
import { useStreakSequence } from '../model/use-streak-sequence';

import { StreakBurst } from './streak-burst';
import { StreakCounter } from './streak-counter';
import { StreakFlame } from './streak-flame';
import { StreakWeek } from './streak-week';

const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_DAYS = 400;
const HISTORY_LIMIT = 5000;
const FLAME_SIZE = 120;
const WEEK_WIDTH = 280;

export const StreakScreen = () => {
  const { t } = useTranslation('streak');
  const router = useRouter();
  const locale = useLocale();
  const { colorScheme } = useColorScheme();

  const params = useLocalSearchParams<{ deckId: string }>();
  const deckId = params[ROUTE_PARAM.DECK_ID];

  const cutoff = useDayCutoff();
  const now = cutoff - 1;
  const { data, updatedAt } = useReviewHistory(cutoff - HISTORY_DAYS * DAY_MS, HISTORY_LIMIT);
  const isLoaded = updatedAt !== undefined;
  const streak = useMemo(() => buildStreakState(data, now), [data, now]);

  const variant = resolveStreakVariant(streak.days);
  const isFlooded = variant.background === STREAK_BACKGROUND.FLOOD;
  const isDark = colorScheme === 'dark';
  const sequence = useStreakSequence(isLoaded, isFlooded);

  const text = isFlooded ? STREAK_FLOOD_TEXT : isDark ? STREAK_TEXT.dark : STREAK_TEXT.light;
  const track = isFlooded ? STREAK_FLOOD_TRACK : isDark ? STREAK_TRACK.dark : STREAK_TRACK.light;
  const flood = isDark ? STREAK_FLOOD.dark : STREAK_FLOOD.light;

  const floodStyle = useAnimatedStyle(() => ({ opacity: sequence.flood.value }));
  const labelStyle = useAnimatedStyle(() => ({ opacity: sequence.label.value }));
  const actionStyle = useAnimatedStyle(() => ({ opacity: sequence.action.value }));

  const handleContinue = useCallback(() => {
    router.replace(routes.sessionSummary(deckId));
  }, [deckId, router]);

  const caption = variant.isMilestone
    ? t('caption.milestone', { count: streak.days })
    : t('caption.base');

  return (
    <Screen edges={['top', 'bottom']}>
      <Animated.View
        pointerEvents="none"
        style={[
          { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: flood },
          floodStyle,
        ]}
      />

      <View className="flex-1 items-center justify-center gap-6">
        <View className="items-center justify-center" style={{ height: FLAME_SIZE }}>
          <StreakBurst progress={sequence.burst} kind={variant.burst} />
          <StreakFlame progress={sequence.flame} size={FLAME_SIZE} />
        </View>

        <View className="items-center">
          <StreakCounter
            progress={sequence.counter}
            previous={formatCount(Math.max(streak.days - 1, 0), locale)}
            current={formatCount(streak.days, locale)}
            kind={variant.counter}
            tone={text.strong}
          />

          <Animated.View style={labelStyle}>
            <Text variant="subtitle" className="font-semibold" style={{ color: text.strong }}>
              {t('days', { count: streak.days })}
            </Text>
          </Animated.View>
        </View>

        <View style={{ width: WEEK_WIDTH }} className="gap-4">
          <StreakWeek
            days={streak.week}
            progress={sequence.week}
            kind={variant.week}
            tone={text.strong}
            mutedTone={text.muted}
            trackTone={track}
          />

          <Animated.View style={labelStyle}>
            <Text variant="caption" className="text-center" style={{ color: text.muted }}>
              {caption}
            </Text>
          </Animated.View>
        </View>
      </View>

      <Animated.View style={actionStyle}>
        <Button
          label={t('actions.continue')}
          size="large"
          variant={isFlooded ? 'onAccent' : 'primary'}
          onPress={handleContinue}
        />
      </Animated.View>
    </Screen>
  );
};
