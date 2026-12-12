import type { TFunction } from 'i18next';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable } from 'react-native';

import { LICENSE_KIND, describeLicense } from '@/shared/lib';
import { Text } from '@/shared/ui';

import {
  resolveCredit,
  type DisplayMedia,
  type MediaCredit as Credit,
} from '../model/display-media';

const toCaption = (credit: Credit, t: TFunction<'common'>): string => {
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

export interface MediaCreditLineProps {
  media: DisplayMedia;
}

export const MediaCreditLine = ({ media }: MediaCreditLineProps) => {
  const { t } = useTranslation('common');

  const credit = resolveCredit(media);
  const caption = credit === null ? '' : toCaption(credit, t);
  const sourceUrl = credit?.sourceUrl ?? null;

  const handleOpenSource = useCallback(() => {
    if (sourceUrl !== null) {
      void Linking.openURL(sourceUrl);
    }
  }, [sourceUrl]);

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
    <Pressable accessibilityRole="link" onPress={handleOpenSource}>
      <Text variant="caption" numberOfLines={2} className="underline">
        {caption}
      </Text>
    </Pressable>
  );
};
