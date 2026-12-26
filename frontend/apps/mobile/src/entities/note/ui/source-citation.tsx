import { SOURCE_KIND, type Source } from '@deckly/api-contract';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { GLYPH, Text, VectorIcon, type GlyphId } from '@/shared/ui';

import { DOCUMENT_UNIT_CITATION_KEY, formatTimestamp } from '../model/source-citation';

const SOURCE_GLYPH = {
  [SOURCE_KIND.DOCUMENT]: GLYPH.DOCUMENT,
  [SOURCE_KIND.TRANSCRIPT]: GLYPH.WAVEFORM,
  [SOURCE_KIND.WEB]: GLYPH.LINK,
} as const satisfies Record<Source['kind'], GlyphId>;

const ICON_SIZE = 14;

export interface SourceCitationProps {
  source: Source | undefined;
  withIcon?: boolean;
}

export const SourceCitation = ({ source, withIcon = false }: SourceCitationProps) => {
  const { t } = useTranslation('generation');

  if (source === undefined) {
    return (
      <Text variant="caption" className="text-warning">
        {t('source.missing')}
      </Text>
    );
  }

  const label =
    source.kind === SOURCE_KIND.DOCUMENT
      ? t(DOCUMENT_UNIT_CITATION_KEY[source.unit], {
          title: source.title,
          number: source.number,
        })
      : source.kind === SOURCE_KIND.TRANSCRIPT
        ? t('source.transcript', {
            title: source.title,
            from: formatTimestamp(source.startMs),
            to: formatTimestamp(source.endMs),
          })
        : t('source.web', { title: source.title });

  if (!withIcon) {
    return (
      <Text variant="caption" numberOfLines={1}>
        {label}
      </Text>
    );
  }

  return (
    <View className="flex-row items-center gap-1.5">
      <VectorIcon glyph={SOURCE_GLYPH[source.kind]} size={ICON_SIZE} className="text-muted" />
      <Text variant="caption" numberOfLines={1} className="flex-1">
        {label}
      </Text>
    </View>
  );
};
