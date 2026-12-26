import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { isLikelyArticleUrl, isRecordingUrl } from '@/shared/lib';
import { BottomSheet, Button, TextField } from '@/shared/ui';

export interface UrlSheetProps {
  visible: boolean;
  onConfirm: (url: string) => void;
  onClose: () => void;
}

export const UrlSheet = ({ visible, onConfirm, onClose }: UrlSheetProps) => {
  const { t } = useTranslation('chat');
  const [value, setValue] = useState('');
  const [isRejected, setIsRejected] = useState(false);
  const trimmed = value.trim();
  const isSupported = isLikelyArticleUrl(trimmed) || isRecordingUrl(trimmed);

  useEffect(() => {
    if (!visible) {
      setIsRejected(false);
    }
  }, [visible]);

  const handleChange = useCallback((next: string) => {
    setValue(next);
    setIsRejected(false);
  }, []);

  const handleConfirm = useCallback(() => {
    if (!isSupported) {
      setIsRejected(true);
      return;
    }

    setValue('');
    setIsRejected(false);
    onConfirm(trimmed);
  }, [isSupported, onConfirm, trimmed]);

  return (
    <BottomSheet
      visible={visible}
      title={t('attach.article.title')}
      closeLabel={t('attach.close')}
      showCloseButton
      onClose={onClose}
    >
      <View className="mt-2 gap-3">
        <TextField
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel={t('attach.urlLabel')}
          placeholder={t('attach.urlPlaceholder')}
          {...(isRejected ? { error: t('attach.urlRejected') } : {})}
          value={value}
          onChangeText={handleChange}
          onSubmitEditing={handleConfirm}
          returnKeyType="go"
        />

        <Button
          label={t('attach.urlConfirm')}
          disabled={trimmed.length === 0}
          onPress={handleConfirm}
        />
      </View>
    </BottomSheet>
  );
};
