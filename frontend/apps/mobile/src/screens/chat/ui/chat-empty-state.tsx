import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Icon, Text } from '@/shared/ui';

import { TopicChip } from './topic-chip';

const EXAMPLE_KEYS = ['roadSigns', 'spanish', 'englishWords', 'skullBones'] as const;

export interface ChatEmptyStateProps {
  onPickExample: (topic: string) => void;
}

export const ChatEmptyState = ({ onPickExample }: ChatEmptyStateProps) => {
  const { t } = useTranslation('chat');

  return (
    <View className="mt-8 gap-6">
      <View className="gap-3">
        <Text variant="display">{t('empty.title')}</Text>
        <Text muted>{t('empty.subtitle')}</Text>
      </View>

      <View className="gap-3">
        <Text variant="label">{t('empty.examplesLabel')}</Text>
        <View className="flex-row flex-wrap gap-2">
          {EXAMPLE_KEYS.map((key) => (
            <TopicChip key={key} label={t(`empty.examples.${key}`)} onPress={onPickExample} />
          ))}
        </View>
      </View>

      <View className="flex-row items-start gap-3 rounded-card bg-primary-soft p-4">
        <Icon name="document-text-outline" size={20} className="mt-0.5 text-primary" />
        <Text variant="label" className="flex-1 text-foreground">
          {t('empty.attachHint')}
        </Text>
      </View>
    </View>
  );
};
