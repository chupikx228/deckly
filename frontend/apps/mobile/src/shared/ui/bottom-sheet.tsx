import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  ReduceMotion,
  SlideInDown,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MOTION } from '@/shared/config';
import { useKeyboardLift } from '@/shared/lib';

import { GLYPH, VectorIcon } from './vector-icon';
import { Text } from './text';

const GRABBER_WIDTH = 36;
const GRABBER_HEIGHT = 5;
const MIN_BOTTOM_PADDING = 16;
const CLOSE_GLYPH_SIZE = 18;

const dimEntering = FadeIn.duration(MOTION.OVERLAY_DIM_MS).reduceMotion(ReduceMotion.System);

const sheetEntering = SlideInDown.springify()
  .damping(MOTION.SLIDE.damping)
  .stiffness(MOTION.SLIDE.stiffness)
  .mass(MOTION.SLIDE.mass)
  .reduceMotion(ReduceMotion.System);

export interface BottomSheetProps {
  visible: boolean;
  title: string;
  closeLabel: string;
  showCloseButton?: boolean;
  onClose: () => void;
  children: ReactNode;
}

export const BottomSheet = ({
  visible,
  title,
  closeLabel,
  showCloseButton = false,
  onClose,
  children,
}: BottomSheetProps) => {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, MIN_BOTTOM_PADDING);
  const lift = useKeyboardLift(bottomPadding);

  const liftStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -lift.value }],
  }));

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View className="flex-1 justify-end">
        <Animated.View
          entering={dimEntering}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          className="bg-black/25"
        />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />

        <Animated.View style={liftStyle}>
          <Animated.View entering={sheetEntering}>
            <View
              className="rounded-t-sheet bg-surface px-4 pt-2"
              style={{ paddingBottom: bottomPadding }}
            >
              <View className="items-center">
                <View
                  style={{ width: GRABBER_WIDTH, height: GRABBER_HEIGHT }}
                  className="rounded-full bg-border"
                />
              </View>

              {showCloseButton ? (
                <View className="h-11 flex-row items-center justify-between">
                  <Text variant="headline">{title}</Text>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={closeLabel}
                    hitSlop={8}
                    onPress={onClose}
                    className="h-11 w-11 items-center justify-center rounded-full bg-neutral"
                  >
                    <VectorIcon
                      glyph={GLYPH.CLOSE}
                      size={CLOSE_GLYPH_SIZE}
                      className="text-foreground"
                    />
                  </Pressable>
                </View>
              ) : (
                <Text variant="heading" className="my-3">
                  {title}
                </Text>
              )}

              {children}
            </View>
          </Animated.View>
        </Animated.View>
      </View>
    </Modal>
  );
};
