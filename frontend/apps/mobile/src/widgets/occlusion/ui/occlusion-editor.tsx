import { Image, type ImageLoadEventData } from 'expo-image';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, type LayoutChangeEvent } from 'react-native';

import { MediaCreditLine, type DisplayMedia } from '@/entities/media';
import type { ImageOcclusionRegion } from '@/entities/note';
import { Button, Text } from '@/shared/ui';

import {
  addRegion,
  canRemoveRegion,
  removeRegion,
  replaceRegion,
  type Size,
} from '../model/geometry';
import { RegionBox } from './region-box';

const FALLBACK_ASPECT_RATIO = 4 / 3;
const EMPTY_FRAME: Size = { width: 0, height: 0 };
const FILL = { width: '100%', height: '100%' } as const;

export interface OcclusionEditorProps {
  media: DisplayMedia;
  regions: readonly ImageOcclusionRegion[];
  onChange: (regions: readonly ImageOcclusionRegion[]) => void;
}

export const OcclusionEditor = ({ media, regions, onChange }: OcclusionEditorProps) => {
  const { t } = useTranslation('deck');

  const [frame, setFrame] = useState<Size>(EMPTY_FRAME);
  const [selected, setSelected] = useState<number | null>(null);
  const [loadedRatio, setLoadedRatio] = useState<number | null>(null);

  const frameStyle = useMemo(
    () => ({ aspectRatio: media.aspectRatio ?? loadedRatio ?? FALLBACK_ASPECT_RATIO }),
    [loadedRatio, media.aspectRatio],
  );

  const handleLoad = useCallback((event: ImageLoadEventData) => {
    setLoadedRatio(event.source.height > 0 ? event.source.width / event.source.height : null);
  }, []);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;

    setFrame({ width, height });
  }, []);

  const handleRegionChange = useCallback(
    (region: ImageOcclusionRegion) => {
      onChange(replaceRegion(regions, region));
    },
    [onChange, regions],
  );

  const handleAdd = useCallback(() => {
    const next = addRegion(regions);
    const added = next[next.length - 1];

    setSelected(added === undefined ? null : added.ordinal);
    onChange(next);
  }, [onChange, regions]);

  const handleRemove = useCallback(() => {
    if (selected === null || !canRemoveRegion(regions)) {
      return;
    }

    onChange(removeRegion(regions, selected));
    setSelected(null);
  }, [onChange, regions, selected]);

  const isMeasured = frame.width > 0 && frame.height > 0;

  return (
    <View className="gap-2">
      <View
        style={frameStyle}
        className="w-full overflow-hidden rounded-card bg-surface"
        onLayout={handleLayout}
      >
        <Image
          source={media.uri}
          style={FILL}
          contentFit="fill"
          cachePolicy="memory-disk"
          accessible
          accessibilityLabel={media.alt}
          onLoad={handleLoad}
        />

        {isMeasured
          ? regions.map((region) => (
              <RegionBox
                key={region.ordinal}
                region={region}
                frame={frame}
                isSelected={region.ordinal === selected}
                onSelect={setSelected}
                onChange={handleRegionChange}
              />
            ))
          : null}
      </View>

      <MediaCreditLine media={media} />

      <Text variant="caption">
        {regions.length === 0
          ? t('occlusion.empty')
          : t('occlusion.count', { count: regions.length })}
      </Text>

      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button label={t('occlusion.add')} variant="secondary" size="small" onPress={handleAdd} />
        </View>
        <View className="flex-1">
          <Button
            label={t('occlusion.remove')}
            variant="ghost"
            size="small"
            disabled={selected === null || !canRemoveRegion(regions)}
            onPress={handleRemove}
          />
        </View>
      </View>
    </View>
  );
};
