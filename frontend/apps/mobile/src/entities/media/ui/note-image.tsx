import { Image } from 'expo-image';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Text } from '@/shared/ui';

import type { DisplayMedia } from '../model/display-media';
import { MediaCreditLine } from './media-credit-line';

const FALLBACK_ASPECT_RATIO = 4 / 3;
const TRANSITION_MS = 160;

export interface NoteImageProps {
  media: DisplayMedia;
}

export const NoteImage = ({ media }: NoteImageProps) => {
  const { t } = useTranslation('common');
  const [hasFailed, setHasFailed] = useState(false);

  const imageStyle = useMemo(
    () => ({ aspectRatio: media.aspectRatio ?? FALLBACK_ASPECT_RATIO }),
    [media.aspectRatio],
  );

  const handleFailure = useCallback(() => {
    setHasFailed(true);
  }, []);

  if (hasFailed) {
    return (
      <View className="w-full items-center justify-center rounded-card bg-surface p-4">
        <Text variant="caption" className="text-center">
          {media.alt.length === 0 ? t('media.unavailable') : media.alt}
        </Text>
      </View>
    );
  }

  return (
    <View className="w-full gap-1">
      <Image
        source={media.uri}
        style={imageStyle}
        className="w-full rounded-card"
        contentFit="contain"
        transition={TRANSITION_MS}
        cachePolicy="memory-disk"
        accessible
        accessibilityLabel={media.alt}
        onError={handleFailure}
      />

      <MediaCreditLine media={media} />
    </View>
  );
};
