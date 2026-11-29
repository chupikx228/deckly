import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { PressableScale, Text } from '@/shared/ui';

export interface ImageToggleProps {
  isEnabled: boolean;
  onToggle: () => void;
}

export const ImageToggle = ({ isEnabled, onToggle }: ImageToggleProps) => {
  const { t } = useTranslation('generation');

  return (
    <View className="flex-row flex-wrap gap-2">
      <PressableScale
        accessibilityRole="button"
        accessibilityState={{ selected: isEnabled }}
        onPress={onToggle}
        className={[
          'rounded-full border px-4 py-2.5',
          isEnabled ? 'border-primary bg-primary-soft' : 'border-border bg-surface',
        ].join(' ')}
      >
        <Text variant="label" className={isEnabled ? 'text-primary' : 'text-foreground'}>
          {t('wizard.includeImages')}
        </Text>
      </PressableScale>
    </View>
  );
};
