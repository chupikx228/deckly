import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import {
  ReduceMotion,
  runOnJS,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { MOTION } from '@/shared/config';

export interface StreakSequence {
  readonly flood: SharedValue<number>;
  readonly burst: SharedValue<number>;
  readonly flame: SharedValue<number>;
  readonly counter: SharedValue<number>;
  readonly label: SharedValue<number>;
  readonly week: SharedValue<number>;
  readonly action: SharedValue<number>;
}

const { STREAK } = MOTION;

const REDUCE = ReduceMotion.System;

const celebrate = () => {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
};

export const useStreakSequence = (isReady: boolean, isFlooded: boolean): StreakSequence => {
  const flood = useSharedValue(0);
  const burst = useSharedValue(0);
  const flame = useSharedValue(0);
  const counter = useSharedValue(0);
  const label = useSharedValue(0);
  const week = useSharedValue(0);
  const action = useSharedValue(0);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    burst.value = withDelay(
      STREAK.BURST_DELAY_MS,
      withTiming(1, { duration: STREAK.BURST_MS, reduceMotion: REDUCE }, (isDone) => {
        if (isDone === true) {
          runOnJS(celebrate)();
        }
      }),
    );

    if (isFlooded) {
      flood.value = withDelay(
        STREAK.BURST_DELAY_MS,
        withTiming(1, { duration: STREAK.FLOOD_MS, reduceMotion: REDUCE }),
      );
    }

    flame.value = withDelay(
      STREAK.FLAME_DELAY_MS,
      withSpring(1, { ...STREAK.FLAME_SPRING, reduceMotion: REDUCE }),
    );

    counter.value = withDelay(
      STREAK.COUNTER_DELAY_MS,
      withSpring(1, { ...STREAK.COUNTER_SPRING, reduceMotion: REDUCE }),
    );

    label.value = withDelay(
      STREAK.LABEL_DELAY_MS,
      withTiming(1, { duration: STREAK.ENTER_MS, reduceMotion: REDUCE }),
    );

    week.value = withDelay(
      STREAK.WEEK_DELAY_MS,
      withTiming(1, { duration: STREAK.ENTER_MS, reduceMotion: REDUCE }),
    );

    action.value = withDelay(
      STREAK.ACTION_DELAY_MS,
      withTiming(1, { duration: STREAK.ENTER_MS, reduceMotion: REDUCE }),
    );
  }, [action, burst, counter, flame, flood, isFlooded, isReady, label, week]);

  return { flood, burst, flame, counter, label, week, action };
};
