import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Text } from '@/shared/ui';

export interface SettingsGroupProps {
  title: string;
  children: ReactNode;
  note?: string | undefined;
}

export const SettingsGroup = ({ title, children, note }: SettingsGroupProps) => (
  <View className="gap-2">
    <Text variant="label" muted className="ml-4">
      {title}
    </Text>

    <View className="overflow-hidden rounded-card border border-border bg-surface">{children}</View>

    {note === undefined ? null : (
      <Text variant="footnote" className="mx-4">
        {note}
      </Text>
    )}
  </View>
);
