import type { ImageOcclusionRegion } from '@/entities/note';

export const MIN_REGION_SIZE = 0.04;
export const DEFAULT_REGION_SIZE = 0.2;

export interface Size {
  readonly width: number;
  readonly height: number;
}

export const toPercent = (value: number): `${number}%` => `${value * 100}%`;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

export const moveRegion = (
  region: ImageOcclusionRegion,
  deltaX: number,
  deltaY: number,
): ImageOcclusionRegion => ({
  ...region,
  x: clamp(region.x + deltaX, 0, 1 - region.width),
  y: clamp(region.y + deltaY, 0, 1 - region.height),
});

const lowerBound = (current: number): number => Math.min(MIN_REGION_SIZE, current);

export const resizeRegion = (
  region: ImageOcclusionRegion,
  deltaWidth: number,
  deltaHeight: number,
): ImageOcclusionRegion => ({
  ...region,
  width: clamp(region.width + deltaWidth, lowerBound(region.width), 1 - region.x),
  height: clamp(region.height + deltaHeight, lowerBound(region.height), 1 - region.y),
});

export const nextOrdinal = (regions: readonly ImageOcclusionRegion[]): number =>
  regions.reduce((highest, region) => Math.max(highest, region.ordinal), 0) + 1;

export const addRegion = (
  regions: readonly ImageOcclusionRegion[],
): readonly ImageOcclusionRegion[] => {
  const offset = Math.min(regions.length, 4) * MIN_REGION_SIZE;

  return [
    ...regions,
    {
      ordinal: nextOrdinal(regions),
      x: clamp(0.1 + offset, 0, 1 - DEFAULT_REGION_SIZE),
      y: clamp(0.1 + offset, 0, 1 - DEFAULT_REGION_SIZE),
      width: DEFAULT_REGION_SIZE,
      height: DEFAULT_REGION_SIZE,
    },
  ];
};

export const replaceRegion = (
  regions: readonly ImageOcclusionRegion[],
  replacement: ImageOcclusionRegion,
): readonly ImageOcclusionRegion[] =>
  regions.map((region) => (region.ordinal === replacement.ordinal ? replacement : region));

export const canRemoveRegion = (regions: readonly ImageOcclusionRegion[]): boolean =>
  regions.length > 1;

export const removeRegion = (
  regions: readonly ImageOcclusionRegion[],
  ordinal: number,
): readonly ImageOcclusionRegion[] => regions.filter((region) => region.ordinal !== ordinal);
