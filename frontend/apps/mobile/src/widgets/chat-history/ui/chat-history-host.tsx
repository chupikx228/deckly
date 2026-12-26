import { useEffect, useState, type PropsWithChildren } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { useThreadSelectionStore } from '@/features/chat-thread';
import { MOTION } from '@/shared/config';
import { useBackHandler } from '@/shared/lib';

import { HISTORY_PANEL_WIDTH, HISTORY_PUSH_RADIUS, HISTORY_PUSH_SHADOW } from '../config/layout';
import { HistoryDrawer } from './history-drawer';

const pushSpring = { ...MOTION.HISTORY_PUSH, reduceMotion: ReduceMotion.System };

export const ChatHistoryHost = ({ children }: PropsWithChildren) => {
  const { t } = useTranslation('chat');
  const isOpen = useThreadSelectionStore((state) => state.isHistoryOpen);
  const closeHistory = useThreadSelectionStore((state) => state.closeHistory);
  const [isMounted, setIsMounted] = useState(false);
  const progress = useSharedValue(0);

  useEffect(() => {
    if (isOpen) {
      setIsMounted(true);
    }

    progress.value = withSpring(isOpen ? 1 : 0, pushSpring, (finished) => {
      if (finished === true && !isOpen) {
        runOnJS(setIsMounted)(false);
      }
    });
  }, [isOpen, progress]);

  useBackHandler(isOpen, closeHistory);

  const surfaceStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.value * HISTORY_PANEL_WIDTH }],
    borderTopLeftRadius: progress.value * HISTORY_PUSH_RADIUS,
    borderBottomLeftRadius: progress.value * HISTORY_PUSH_RADIUS,
    shadowOpacity: progress.value * HISTORY_PUSH_SHADOW.opacity,
  }));

  const clipStyle = useAnimatedStyle(() => ({
    borderTopLeftRadius: progress.value * HISTORY_PUSH_RADIUS,
    borderBottomLeftRadius: progress.value * HISTORY_PUSH_RADIUS,
  }));

  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  return (
    <View className="flex-1 bg-surface">
      {isMounted ? <HistoryDrawer /> : null}

      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            shadowColor: HISTORY_PUSH_SHADOW.color,
            shadowOffset: HISTORY_PUSH_SHADOW.offset,
            shadowRadius: HISTORY_PUSH_SHADOW.radius,
          },
          surfaceStyle,
        ]}
      >
        <Animated.View className="flex-1 overflow-hidden bg-surface" style={clipStyle}>
          {children}

          {isMounted ? (
            <Animated.View style={[StyleSheet.absoluteFill, scrimStyle]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('attach.close')}
                className="flex-1 bg-foreground/[0.18]"
                onPress={closeHistory}
              />
            </Animated.View>
          ) : null}
        </Animated.View>
      </Animated.View>
    </View>
  );
};
