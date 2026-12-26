import type { ReactNode } from 'react';
import { View } from 'react-native';

import { PressableScale } from './pressable-scale';

export interface CardProps {
  children: ReactNode;
  onPress?: (() => void) | undefined;
  className?: string | undefined;
}

const BASE_CLASS = 'rounded-card border border-border bg-surface p-4';

export const Card = ({ children, onPress, className }: CardProps) => {
  if (onPress === undefined) {
    return <View className={[BASE_CLASS, className ?? ''].join(' ')}>{children}</View>;
  }

  return (
    <PressableScale
      accessibilityRole="button"
      onPress={onPress}
      className={[BASE_CLASS, className ?? ''].join(' ')}
    >
      {children}
    </PressableScale>
  );
};
