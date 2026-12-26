import { useEffect } from 'react';
import { Keyboard, Platform, type KeyboardEvent } from 'react-native';
import {
  Easing,
  ReduceMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { MOTION } from '@/shared/config';

const SHOW_EVENT = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
const HIDE_EVENT = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

const KEYBOARD_EASING = Easing.bezier(0.17, 0.59, 0.25, 1);

const toDuration = (event: KeyboardEvent): number =>
  event.duration > 0 ? event.duration : MOTION.KEYBOARD_MS;

export const useKeyboardLift = (clearance: number): SharedValue<number> => {
  const lift = useSharedValue(0);

  useEffect(() => {
    const animate = (to: number, duration: number) => {
      lift.value = withTiming(to, {
        duration,
        easing: KEYBOARD_EASING,
        reduceMotion: ReduceMotion.System,
      });
    };

    const show = Keyboard.addListener(SHOW_EVENT, (event: KeyboardEvent) => {
      animate(Math.max(0, event.endCoordinates.height - clearance), toDuration(event));
    });

    const hide = Keyboard.addListener(HIDE_EVENT, (event: KeyboardEvent) => {
      animate(0, toDuration(event));
    });

    return () => {
      show.remove();
      hide.remove();
    };
  }, [clearance, lift]);

  return lift;
};
