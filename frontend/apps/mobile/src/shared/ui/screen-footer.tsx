import type { ReactNode } from 'react';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { useKeyboardLift } from '@/shared/lib';

const BASE_PADDING = 8;

export interface ScreenFooterProps {
  children: ReactNode;
  clearance: number;
}

export const ScreenFooter = ({ children, clearance }: ScreenFooterProps) => {
  const bottomPadding = clearance === 0 ? BASE_PADDING : clearance;
  const lift = useKeyboardLift(Math.max(0, bottomPadding - BASE_PADDING));

  const liftStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -lift.value }],
  }));

  return (
    <Animated.View className="px-gutter pt-3" style={[{ paddingBottom: bottomPadding }, liftStyle]}>
      {children}
    </Animated.View>
  );
};
