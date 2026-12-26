import { View, type TextStyle } from 'react-native';

import { Text } from './text';

const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

export interface StatTileProps {
  value: string;
  label: string;
  isEmpty?: boolean;
}

export const StatTile = ({ value, label, isEmpty = false }: StatTileProps) => (
  <View className="flex-1 gap-0.5 rounded-[18px] border border-border bg-surface px-3.5 py-3">
    <Text variant="metric" muted={isEmpty} style={TABULAR}>
      {value}
    </Text>
    <Text variant="footnote">{label}</Text>
  </View>
);
