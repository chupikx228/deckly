import { MEDIA_KIND, type Media } from '@deckly/api-contract';
import { describe, expect, it } from 'vitest';

import type { MediaRow } from '@/shared/db';

import {
  pickRowImage,
  resolveCredit,
  toDisplayMediaFromGenerated,
  toDisplayMediaFromRow,
} from './display-media';

const row = (overrides: Partial<MediaRow> = {}): MediaRow => ({
  id: 'media-1',
  remoteId: '0fd4a2a4-6c1a-4f2e-9e2b-2a1c3d4e5f60',
  noteId: 'note-1',
  kind: MEDIA_KIND.IMAGE,
  localUri: 'file:///images/media-1.jpg',
  remoteUrl: 'https://example.org/media-1.jpg',
  alt: 'A warning sign',
  width: 640,
  height: 480,
  license: 'CC-BY-SA-3.0',
  author: 'Jane Doe',
  title: 'Warning sign',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Warning.jpg',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});

const generated = (overrides: Partial<Media> = {}): Media => ({
  mediaId: '0fd4a2a4-6c1a-4f2e-9e2b-2a1c3d4e5f60',
  kind: MEDIA_KIND.IMAGE,
  url: 'https://example.org/media-1.jpg',
  alt: 'A warning sign',
  width: 640,
  height: 480,
  license: 'CC0-1.0',
  ...overrides,
});

describe('toDisplayMediaFromRow', () => {
  it('prefers the downloaded file over the expiring remote url', () => {
    expect(toDisplayMediaFromRow(row())?.uri).toBe('file:///images/media-1.jpg');
  });

  it('falls back to the remote url when nothing was downloaded', () => {
    expect(toDisplayMediaFromRow(row({ localUri: null }))?.uri).toBe(
      'https://example.org/media-1.jpg',
    );
  });

  it('treats a blank local uri as absent rather than as a usable path', () => {
    expect(toDisplayMediaFromRow(row({ localUri: '   ' }))?.uri).toBe(
      'https://example.org/media-1.jpg',
    );
  });

  it('drops a row with no usable uri at all', () => {
    expect(toDisplayMediaFromRow(row({ localUri: null, remoteUrl: null }))).toBeNull();
  });

  it('drops audio, which the app has no player for', () => {
    expect(toDisplayMediaFromRow(row({ kind: MEDIA_KIND.AUDIO }))).toBeNull();
  });

  it('computes the aspect ratio from the stored dimensions', () => {
    expect(toDisplayMediaFromRow(row())?.aspectRatio).toBeCloseTo(640 / 480);
  });

  it('leaves the aspect ratio unset when a dimension is missing', () => {
    expect(toDisplayMediaFromRow(row({ height: null }))?.aspectRatio).toBeNull();
  });

  it('leaves the aspect ratio unset rather than dividing by a zero height', () => {
    expect(toDisplayMediaFromRow(row({ height: 0 }))?.aspectRatio).toBeNull();
  });

  it('leaves the aspect ratio unset for a negative dimension', () => {
    expect(toDisplayMediaFromRow(row({ width: -640 }))?.aspectRatio).toBeNull();
  });

  it('clamps an absurdly wide image so it cannot collapse the layout', () => {
    expect(toDisplayMediaFromRow(row({ width: 10_000, height: 1 }))?.aspectRatio).toBe(5);
  });

  it('clamps an absurdly tall image the same way', () => {
    expect(toDisplayMediaFromRow(row({ width: 1, height: 10_000 }))?.aspectRatio).toBe(0.2);
  });

  it('leaves the aspect ratio unset for a dimension that is not a finite number', () => {
    expect(toDisplayMediaFromRow(row({ width: Number.NaN }))?.aspectRatio).toBeNull();
    expect(
      toDisplayMediaFromRow(row({ height: Number.POSITIVE_INFINITY }))?.aspectRatio,
    ).toBeNull();
  });
});

describe('toDisplayMediaFromGenerated', () => {
  it('reads an image that carries no attribution', () => {
    const display = toDisplayMediaFromGenerated(generated());

    expect(display?.author).toBeNull();
    expect(display?.sourceUrl).toBeNull();
    expect(display?.license).toBe('CC0-1.0');
  });

  it('reads the author and source page out of the attribution object', () => {
    const display = toDisplayMediaFromGenerated(
      generated({
        license: 'CC-BY-4.0',
        attribution: {
          author: 'Jane Doe',
          title: 'Warning sign',
          sourceUrl: 'https://commons.wikimedia.org/wiki/File:Warning.jpg',
          licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        },
      }),
    );

    expect(display?.author).toBe('Jane Doe');
    expect(display?.sourceUrl).toBe('https://commons.wikimedia.org/wiki/File:Warning.jpg');
  });

  it('keeps an image whose alt is missing, so the caption still renders', () => {
    expect(toDisplayMediaFromGenerated(generated({ alt: undefined }))?.alt).toBe('');
  });
});

describe('pickRowImage', () => {
  it('returns the first image, skipping audio that precedes it', () => {
    const picked = pickRowImage([
      row({ id: 'a', kind: MEDIA_KIND.AUDIO }),
      row({ id: 'b', localUri: 'file:///images/b.jpg' }),
    ]);

    expect(picked?.uri).toBe('file:///images/b.jpg');
  });

  it('returns nothing for an empty list', () => {
    expect(pickRowImage([])).toBeNull();
  });

  it('returns nothing while the query has not resolved', () => {
    expect(pickRowImage(undefined)).toBeNull();
  });
});

describe('resolveCredit', () => {
  const display = (overrides: Partial<ReturnType<typeof toDisplayMediaFromRow>> = {}) => ({
    uri: 'file:///images/media-1.jpg',
    alt: 'A warning sign',
    license: 'CC-BY-SA-3.0',
    author: 'Jane Doe',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Warning.jpg',
    aspectRatio: null,
    ...overrides,
  });

  it('credits the author alongside the licence', () => {
    expect(resolveCredit(display())).toEqual({
      author: 'Jane Doe',
      license: 'CC-BY-SA-3.0',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Warning.jpg',
    });
  });

  it('shows the licence alone for a CC0 image with no author', () => {
    expect(resolveCredit(display({ license: 'CC0-1.0', author: null, sourceUrl: null }))).toEqual({
      author: null,
      license: 'CC0-1.0',
      sourceUrl: null,
    });
  });

  it('renders no caption when there is neither an author nor a licence', () => {
    expect(resolveCredit(display({ license: '', author: null, sourceUrl: null }))).toBeNull();
  });

  it('still credits a known author when the licence is missing', () => {
    expect(resolveCredit(display({ license: '' }))).toEqual({
      author: 'Jane Doe',
      license: null,
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Warning.jpg',
    });
  });

  it('refuses a source url that is not http, so the caption cannot open a scheme handler', () => {
    expect(resolveCredit(display({ sourceUrl: 'javascript:alert(1)' }))?.sourceUrl).toBeNull();
    expect(resolveCredit(display({ sourceUrl: 'tel:+1900000000' }))?.sourceUrl).toBeNull();
    expect(resolveCredit(display({ sourceUrl: 'deckly://decks' }))?.sourceUrl).toBeNull();
  });

  it('keeps a plain http source url', () => {
    expect(resolveCredit(display({ sourceUrl: 'http://example.org/page' }))?.sourceUrl).toBe(
      'http://example.org/page',
    );
  });
});
