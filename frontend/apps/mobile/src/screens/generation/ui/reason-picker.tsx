import type { RejectionReason } from '@deckly/api-contract';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { BottomSheet, Text } from '@/shared/ui';

import { REJECTION_REASON_LABEL_KEY, REJECTION_REASON_OPTIONS } from '../model/rejection-options';

export interface ReasonPickerProps {
  visible: boolean;
  onPick: (reason: RejectionReason) => void;
  onCancel: () => void;
}

export const ReasonPicker = ({ visible, onPick, onCancel }: ReasonPickerProps) => {
  const { t } = useTranslation('generation');
  const { t: tCommon } = useTranslation('common');

  return (
    <BottomSheet
      visible={visible}
      title={t('rejection.prompt')}
      closeLabel={tCommon('actions.cancel')}
      showCloseButton
      onClose={onCancel}
    >
      <View className="overflow-hidden rounded-card border border-border">
        {REJECTION_REASON_OPTIONS.map((reason, index) => (
          <Pressable
            key={reason}
            accessibilityRole="button"
            onPress={() => {
              onPick(reason);
            }}
            className={['bg-surface px-4 py-3.5', index === 0 ? '' : 'border-t border-border'].join(
              ' ',
            )}
          >
            <Text variant="label">{t(REJECTION_REASON_LABEL_KEY[reason])}</Text>
          </Pressable>
        ))}
      </View>
    </BottomSheet>
  );
};
