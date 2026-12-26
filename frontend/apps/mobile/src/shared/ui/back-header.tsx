import type { ReactNode } from 'react';
import { View } from 'react-native';

import { IconButton } from './icon-button';
import { Text } from './text';

export interface BackHeaderProps {
  onBack: () => void;
  accessibilityLabel: string;
  title?: string;
  action?: ReactNode;
}

export const BackHeader = ({ onBack, accessibilityLabel, title, action }: BackHeaderProps) => (
  <View className="h-[44px] flex-row items-center justify-between">
    <IconButton
      name="chevron-back"
      surface="glass"
      accessibilityLabel={accessibilityLabel}
      onPress={onBack}
    />

    {title === undefined ? null : (
      <Text
        variant="subtitle"
        numberOfLines={1}
        className="mx-3 flex-1 text-center text-[17px] leading-[22px]"
      >
        {title}
      </Text>
    )}

    <View className="h-[44px] min-w-[44px] items-end justify-center">{action ?? null}</View>
  </View>
);
