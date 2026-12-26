import { describe, expect, it } from 'vitest';

import { DECK_ACCENTS } from '@/shared/config/colors';

import { toDeckAccent, toDeckAccentIndex } from './deck-accent';

describe('toDeckAccentIndex', () => {
  it('stays inside the palette for an empty id', () => {
    expect(toDeckAccentIndex('')).toBe(0);
  });

  it('returns the same index for the same id', () => {
    const id = '9f1c2b7a-0d44-4b21-9f0e-2c8a51d3e7b4';

    expect(toDeckAccentIndex(id)).toBe(toDeckAccentIndex(id));
  });

  it('stays inside the palette for a very long id', () => {
    const index = toDeckAccentIndex('x'.repeat(10000));

    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThan(DECK_ACCENTS.dark.length);
  });

  it('stays inside the palette for non-ascii and emoji ids', () => {
    for (const id of ['колода', '🧪🧬🔬', '\u0000', ' ']) {
      const index = toDeckAccentIndex(id);

      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(DECK_ACCENTS.dark.length);
    }
  });

  it('spreads a realistic set of ids over more than one colour', () => {
    const ids = Array.from({ length: 24 }, (_, i) => `deck-${i}-${i * 7919}`);
    const used = new Set(ids.map(toDeckAccentIndex));

    expect(used.size).toBeGreaterThan(1);
  });
});

describe('toDeckAccent', () => {
  it('picks from the dark palette when dark', () => {
    expect(DECK_ACCENTS.dark).toContainEqual(toDeckAccent('any-deck', true));
  });

  it('picks from the light palette when light', () => {
    expect(DECK_ACCENTS.light).toContainEqual(toDeckAccent('any-deck', false));
  });

  it('gives one deck the same slot in both themes', () => {
    const id = 'stable-deck';
    const index = toDeckAccentIndex(id);

    expect(toDeckAccent(id, true)).toEqual(DECK_ACCENTS.dark[index]);
    expect(toDeckAccent(id, false)).toEqual(DECK_ACCENTS.light[index]);
  });
});
