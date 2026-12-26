import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { GENERATION_SOURCE, type GenerationSource } from '@/shared/config';
import { Icon, Text } from '@/shared/ui';

export const ATTACHMENT_ICON_NAME = {
  [GENERATION_SOURCE.TOPIC]: 'chatbubble-outline',
  [GENERATION_SOURCE.DOCUMENT]: 'document-text-outline',
  [GENERATION_SOURCE.ARTICLE]: 'link-outline',
  [GENERATION_SOURCE.RECORDING]: 'mic-outline',
} as const satisfies Record<GenerationSource, string>;

const LABEL_KEY = {
  [GENERATION_SOURCE.TOPIC]: 'attachment.document',
  [GENERATION_SOURCE.DOCUMENT]: 'attachment.document',
  [GENERATION_SOURCE.ARTICLE]: 'attachment.article',
  [GENERATION_SOURCE.RECORDING]: 'attachment.recording',
} as const satisfies Record<GenerationSource, string>;

export interface AttachmentBubbleProps {
  sourceKind: GenerationSource;
  filename: string;
}

export const AttachmentBubble = ({ sourceKind, filename }: AttachmentBubbleProps) => {
  const { t } = useTranslation('chat');

  return (
    <View className="max-w-[280px] flex-row items-center gap-2.5 self-end rounded-[20px] rounded-br-md bg-primary px-3.5 py-2.5">
      <Icon name={ATTACHMENT_ICON_NAME[sourceKind]} size={20} className="text-white" />

      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-white">
          {filename}
        </Text>
        <Text variant="caption" className="text-white/70">
          {t(LABEL_KEY[sourceKind])}
        </Text>
      </View>
    </View>
  );
};
