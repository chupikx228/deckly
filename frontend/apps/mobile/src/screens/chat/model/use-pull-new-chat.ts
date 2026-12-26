import * as Haptics from 'expo-haptics';
import { useCallback, useEffect } from 'react';
import {
  ReduceMotion,
  runOnJS,
  useAnimatedScrollHandler,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { MOTION } from '@/shared/config';

export const PULL_DISTANCE = 72;

const notifyArmed = () => {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
};

export const usePullNewChat = (isEnabled: boolean, onTrigger: () => void) => {
  const progress = useSharedValue(0);
  const armScale = useSharedValue(0);
  const isArmed = useSharedValue(false);
  const isDragging = useSharedValue(false);

  const trigger = useCallback(() => {
    onTrigger();
  }, [onTrigger]);

  useEffect(() => {
    if (isEnabled) {
      return;
    }

    isArmed.value = false;
    armScale.value = withTiming(0, { duration: MOTION.PULL_RELEASE_MS });
    progress.value = withTiming(0, { duration: MOTION.PULL_RELEASE_MS });
  }, [armScale, isArmed, isEnabled, progress]);

  const onScroll = useAnimatedScrollHandler(
    {
      onBeginDrag: () => {
        isDragging.value = true;
      },
      onScroll: (event) => {
        if (!isEnabled || !isDragging.value) {
          progress.value = 0;
          return;
        }

        const maxOffset = Math.max(0, event.contentSize.height - event.layoutMeasurement.height);
        const pulled = (event.contentOffset.y - maxOffset) / PULL_DISTANCE;
        const next = Math.min(Math.max(pulled, 0), 1);

        progress.value = next;

        if (next === 1 && !isArmed.value) {
          isArmed.value = true;
          armScale.value = withSpring(1, {
            ...MOTION.PULL_SNAP,
            reduceMotion: ReduceMotion.System,
          });
          runOnJS(notifyArmed)();
          return;
        }

        if (next < 1 && isArmed.value) {
          isArmed.value = false;
          armScale.value = withTiming(0, { duration: MOTION.PULL_RELEASE_MS });
        }
      },
      onEndDrag: () => {
        isDragging.value = false;

        if (!isArmed.value) {
          return;
        }

        isArmed.value = false;
        armScale.value = withTiming(0, { duration: MOTION.PULL_RELEASE_MS });
        runOnJS(trigger)();
      },
    },
    [isEnabled, trigger],
  );

  return { progress, armScale, onScroll };
};
