import { describe, expect, it } from 'vitest';

import { LOCALE } from '@/shared/config/locales';

import {
  DECK_LANGUAGE_AUTO,
  detectLanguage,
  isAutoLanguage,
  resolveDeckLanguage,
  toDeckLanguage,
} from './deck-language';

describe('detectLanguage', () => {
  it('reads Cyrillic text as Russian', () => {
    expect(detectLanguage('Основные вулканы Исландии', LOCALE.EN)).toBe(LOCALE.RU);
  });

  it('reads Latin text as English', () => {
    expect(detectLanguage('Bones of the human skull', LOCALE.RU)).toBe(LOCALE.EN);
  });

  it('falls back when there is no source at all', () => {
    expect(detectLanguage(null, LOCALE.RU)).toBe(LOCALE.RU);
  });

  it('falls back on whitespace alone rather than guessing English', () => {
    expect(detectLanguage('   \n\t ', LOCALE.RU)).toBe(LOCALE.RU);
  });

  it('reads a single Cyrillic character among Latin as Russian', () => {
    expect(detectLanguage('PDF про вулканы', LOCALE.EN)).toBe(LOCALE.RU);
  });

  it('reads digits and punctuation alone as English', () => {
    expect(detectLanguage('1969 — 2026 (!)', LOCALE.RU)).toBe(LOCALE.EN);
  });
});

describe('resolveDeckLanguage', () => {
  it('detects from the source when the draft says auto', () => {
    expect(resolveDeckLanguage(DECK_LANGUAGE_AUTO, 'Столицы Европы', LOCALE.EN)).toBe(LOCALE.RU);
  });

  it('keeps an explicit choice even when the source is another language', () => {
    expect(resolveDeckLanguage(LOCALE.EN, 'Столицы Европы', LOCALE.RU)).toBe(LOCALE.EN);
  });

  it('keeps an explicit choice when there is no source to read', () => {
    expect(resolveDeckLanguage(LOCALE.RU, null, LOCALE.EN)).toBe(LOCALE.RU);
  });

  it('falls back when the stored value is neither auto nor supported', () => {
    expect(resolveDeckLanguage('klingon', null, LOCALE.RU)).toBe(LOCALE.RU);
  });
});

describe('toDeckLanguage', () => {
  it('keeps the auto sentinel', () => {
    expect(toDeckLanguage(DECK_LANGUAGE_AUTO)).toBe(DECK_LANGUAGE_AUTO);
  });

  it('keeps a supported locale', () => {
    expect(toDeckLanguage(LOCALE.RU)).toBe(LOCALE.RU);
  });

  it('falls back to auto for a stored value it does not recognise', () => {
    expect(toDeckLanguage('de')).toBe(DECK_LANGUAGE_AUTO);
  });

  it('falls back to auto for an empty stored value', () => {
    expect(toDeckLanguage('')).toBe(DECK_LANGUAGE_AUTO);
  });
});

describe('isAutoLanguage', () => {
  it('is true only for the auto sentinel', () => {
    expect(isAutoLanguage(DECK_LANGUAGE_AUTO)).toBe(true);
    expect(isAutoLanguage(LOCALE.EN)).toBe(false);
  });
});
