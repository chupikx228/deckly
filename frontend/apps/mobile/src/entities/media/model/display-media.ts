import { MEDIA_KIND, type Media } from '@deckly/api-contract';

import type { MediaRow } from '@/shared/db';

export interface DisplayMedia {
  readonly uri: string;
  readonly alt: string;
  readonly license: string;
  readonly author: string | null;
  readonly sourceUrl: string | null;
  readonly aspectRatio: number | null;
}

export interface MediaCredit {
  readonly author: string | null;
  readonly license: string | null;
  readonly sourceUrl: string | null;
}

const MIN_ASPECT_RATIO = 0.2;
const MAX_ASPECT_RATIO = 5;
const HTTP_URL = /^https?:\/\//i;

const toAspectRatio = (
  width: number | null | undefined,
  height: number | null | undefined,
): number | null => {
  if (width === null || width === undefined || height === null || height === undefined) {
    return null;
  }

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }

  return Math.min(Math.max(width / height, MIN_ASPECT_RATIO), MAX_ASPECT_RATIO);
};

const blankToNull = (value: string | null | undefined): string | null => {
  if (value === null || value === undefined) {
    return null;
  }

  const trimmed = value.trim();

  return trimmed.length === 0 ? null : trimmed;
};

export const toDisplayMediaFromRow = (row: MediaRow): DisplayMedia | null => {
  if (row.kind !== MEDIA_KIND.IMAGE) {
    return null;
  }

  const uri = blankToNull(row.localUri) ?? blankToNull(row.remoteUrl);

  if (uri === null) {
    return null;
  }

  return {
    uri,
    alt: blankToNull(row.alt) ?? '',
    license: blankToNull(row.license) ?? '',
    author: blankToNull(row.author),
    sourceUrl: blankToNull(row.sourceUrl),
    aspectRatio: toAspectRatio(row.width, row.height),
  };
};

export const toDisplayMediaFromGenerated = (media: Media): DisplayMedia | null => {
  if (media.kind !== MEDIA_KIND.IMAGE) {
    return null;
  }

  const uri = blankToNull(media.url);

  if (uri === null) {
    return null;
  }

  return {
    uri,
    alt: blankToNull(media.alt) ?? '',
    license: blankToNull(media.license) ?? '',
    author: blankToNull(media.attribution?.author),
    sourceUrl: blankToNull(media.attribution?.sourceUrl),
    aspectRatio: toAspectRatio(media.width, media.height),
  };
};

export const pickRowImage = (rows: readonly MediaRow[] | undefined): DisplayMedia | null => {
  for (const row of rows ?? []) {
    const display = toDisplayMediaFromRow(row);

    if (display !== null) {
      return display;
    }
  }

  return null;
};

export const pickRowImageByRemoteId = (
  rows: readonly MediaRow[] | undefined,
  remoteId: string,
): DisplayMedia | null => {
  for (const row of rows ?? []) {
    if (row.remoteId === remoteId) {
      return toDisplayMediaFromRow(row);
    }
  }

  return null;
};

export const pickGeneratedImageById = (
  items: readonly Media[] | undefined,
  mediaId: string,
): DisplayMedia | null => {
  for (const item of items ?? []) {
    if (item.mediaId === mediaId) {
      return toDisplayMediaFromGenerated(item);
    }
  }

  return null;
};

export const pickGeneratedImage = (items: readonly Media[] | undefined): DisplayMedia | null => {
  for (const item of items ?? []) {
    const display = toDisplayMediaFromGenerated(item);

    if (display !== null) {
      return display;
    }
  }

  return null;
};

export const resolveCredit = (media: DisplayMedia): MediaCredit | null => {
  const license = media.license.length === 0 ? null : media.license;

  if (media.author === null && license === null) {
    return null;
  }

  const sourceUrl =
    media.sourceUrl !== null && HTTP_URL.test(media.sourceUrl) ? media.sourceUrl : null;

  return { author: media.author, license, sourceUrl };
};
