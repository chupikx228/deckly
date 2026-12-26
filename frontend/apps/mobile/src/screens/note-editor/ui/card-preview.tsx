import { View } from 'react-native';

import type { TextCardFaces } from '@/entities/note';
import { Text } from '@/shared/ui';

const BOX_PADDING = 16;
const BOX_GAP = 10;

export interface CardPreviewProps {
  faces: TextCardFaces | null;
  emptyLabel: string;
}

export const CardPreview = ({ faces, emptyLabel }: CardPreviewProps) => {
  if (faces === null) {
    return (
      <View className="rounded-card bg-primary-soft" style={{ padding: BOX_PADDING, gap: BOX_GAP }}>
        <Text variant="body" muted className="text-[14px] leading-[20px]">
          {emptyLabel}
        </Text>
      </View>
    );
  }

  return (
    <View className="rounded-card bg-primary-soft" style={{ padding: BOX_PADDING, gap: BOX_GAP }}>
      <Text className="text-[17px] font-bold leading-[23px] text-foreground">{faces.question}</Text>

      <View className="h-px bg-border" />

      <Text className="text-[16px] font-semibold leading-[22px] !text-primary">{faces.answer}</Text>

      {faces.hint === null ? null : (
        <Text muted className="text-[14px] leading-[20px]">
          {faces.hint}
        </Text>
      )}
    </View>
  );
};
