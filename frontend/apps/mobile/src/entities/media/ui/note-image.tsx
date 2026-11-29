import { Image } from 'expo-image';
import type { TFunction } from 'i18next';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, View } from 'react-native';

import { LICENSE_KIND, describeLicense } from '@/shared/lib';
import { Text } from '@/shared/ui';

import { resolveCredit, type DisplayMedia, type MediaCredit } from '../model/display-media';

const FALLBACK_ASPECT_RATIO = 4 / 3;
const TRANSITION_MS = 160;

const toCaption = (credit: MediaCredit, t: TFunction<'common'>): string => {
  const license = credit.license === null ? null : describeLicense(credit.license);

  if (license === null) {
    return credit.author === null ? '' : t('media.creditOnly', { author: credit.author });
  }

  if (license.kind === LICENSE_KIND.PUBLIC_DOMAIN) {
    return credit.author === null
      ? t('media.publicDomain')
      : t('media.creditPublicDomain', { author: credit.author });
  }

  return credit.author === null
    ? t('media.licensed', { license: license.label })
    : t('media.creditLicensed', { author: credit.author, license: license.label });
};

interface CreditLineProps {
  caption: string;
  sourceUrl: string | null;
  onOpenSource: () => void;
}

const CreditLine = ({ caption, sourceUrl, onOpenSource }: CreditLineProps) => {
  if (caption.length === 0) {
    return null;
  }

  if (sourceUrl === null) {
    return (
      <Text variant="caption" numberOfLines={2}>
        {caption}
      </Text>
    );
  }

  return (
    <Pressable accessibilityRole="link" onPress={onOpenSource}>
      <Text variant="caption" numberOfLines={2} className="underline">
        {caption}
      </Text>
    </Pressable>
  );
};

export interface NoteImageProps {
  media: DisplayMedia;
}

export const NoteImage = ({ media }: NoteImageProps) => {
  const { t } = useTranslation('common');
  const [hasFailed, setHasFailed] = useState(false);

  const credit = resolveCredit(media);
  const caption = credit === null ? '' : toCaption(credit, t);
  const sourceUrl = credit?.sourceUrl ?? null;

  const imageStyle = useMemo(
    () => ({ aspectRatio: media.aspectRatio ?? FALLBACK_ASPECT_RATIO }),
    [media.aspectRatio],
  );

  const handleFailure = useCallback(() => {
    setHasFailed(true);
  }, []);

  const handleOpenSource = useCallback(() => {
    if (sourceUrl !== null) {
      void Linking.openURL(sourceUrl);
    }
  }, [sourceUrl]);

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

      <CreditLine caption={caption} sourceUrl={sourceUrl} onOpenSource={handleOpenSource} />
    </View>
  );
};
