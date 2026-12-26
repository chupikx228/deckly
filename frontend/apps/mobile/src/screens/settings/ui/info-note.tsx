import { View } from 'react-native';

import { GLYPH, Text, VectorIcon } from '@/shared/ui';

const ICON_SIZE = 20;

export interface InfoNoteProps {
  text: string;
}

export const InfoNote = ({ text }: InfoNoteProps) => (
  <View className="flex-row gap-3 rounded-card bg-primary-soft p-4">
    <View className="mt-0.5">
      <VectorIcon glyph={GLYPH.PHONE} size={ICON_SIZE} className="text-primary" />
    </View>

    <Text variant="label" className="flex-1">
      {text}
    </Text>
  </View>
);
