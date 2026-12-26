import { useMemo } from 'react';
import { Gesture } from 'react-native-gesture-handler';

type SwipeGesture = ReturnType<typeof Gesture.Pan>;

const ACTIVATION_X = 24;
const FAIL_Y = 20;
const TRIGGER_DISTANCE = 72;
const TRIGGER_VELOCITY = 600;

export const useSwipeHistory = (isEnabled: boolean, onOpen: () => void): SwipeGesture =>
  useMemo(
    () =>
      Gesture.Pan()
        .enabled(isEnabled)
        .activeOffsetX(ACTIVATION_X)
        .failOffsetY([-FAIL_Y, FAIL_Y])
        .onEnd((event) => {
          if (event.translationX < ACTIVATION_X) {
            return;
          }

          if (event.translationX >= TRIGGER_DISTANCE || event.velocityX >= TRIGGER_VELOCITY) {
            onOpen();
          }
        })
        .runOnJS(true),
    [isEnabled, onOpen],
  );
