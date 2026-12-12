import { Image, type ImageLoadEventData } from 'expo-image';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';

import { MediaCreditLine, type DisplayMedia } from '@/entities/media';
import type { ImageOcclusionRegion } from '@/entities/note';
import { Text } from '@/shared/ui';

import { toPercent } from '../model/geometry';

const FALLBACK_ASPECT_RATIO = 4 / 3;
const FILL = { width: '100%', height: '100%' } as const;

interface RegionMaskProps {
  region: ImageOcclusionRegion;
  isAsked: boolean;
}

const RegionMask = ({ region, isAsked }: RegionMaskProps) => {
  const style = useMemo(
    () => ({
      left: toPercent(region.x),
      top: toPercent(region.y),
      width: toPercent(region.width),
      height: toPercent(region.height),
    }),
    [region.height, region.width, region.x, region.y],
  );

  return (
    <View
      style={style}
      className={[
        'absolute rounded-sm border border-white/70',
        isAsked ? 'bg-accent' : 'bg-occlusion',
      ].join(' ')}
    />
  );
};

export interface OcclusionViewProps {
  media: DisplayMedia;
  regions: readonly ImageOcclusionRegion[];
  askedOrdinal: number;
  isRevealed: boolean;
  unavailableLabel: string;
}

export const OcclusionView = ({
  media,
  regions,
  askedOrdinal,
  isRevealed,
  unavailableLabel,
}: OcclusionViewProps) => {
  const [loadedRatio, setLoadedRatio] = useState<number | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const ratio = media.aspectRatio ?? loadedRatio ?? FALLBACK_ASPECT_RATIO;

  const frameStyle = useMemo(() => ({ aspectRatio: ratio }), [ratio]);

  const hidden = useMemo(
    () => regions.filter((region) => !(isRevealed && region.ordinal === askedOrdinal)),
    [askedOrdinal, isRevealed, regions],
  );

  const handleLoad = useCallback((event: ImageLoadEventData) => {
    setLoadedRatio(event.source.height > 0 ? event.source.width / event.source.height : null);
  }, []);

  const handleFailure = useCallback(() => {
    setHasFailed(true);
  }, []);

  if (hasFailed) {
    return (
      <View className="w-full items-center justify-center rounded-card bg-surface p-4">
        <Text variant="caption" className="text-center">
          {media.alt.length === 0 ? unavailableLabel : media.alt}
        </Text>
      </View>
    );
  }

  return (
    <View className="w-full gap-1">
      <View style={frameStyle} className="w-full overflow-hidden rounded-card">
        <Image
          source={media.uri}
          style={FILL}
          contentFit="fill"
          cachePolicy="memory-disk"
          accessible
          accessibilityLabel={media.alt}
          onLoad={handleLoad}
          onError={handleFailure}
        />

        {hidden.map((region) => (
          <RegionMask
            key={region.ordinal}
            region={region}
            isAsked={region.ordinal === askedOrdinal}
          />
        ))}
      </View>

      <MediaCreditLine media={media} />
    </View>
  );
};
