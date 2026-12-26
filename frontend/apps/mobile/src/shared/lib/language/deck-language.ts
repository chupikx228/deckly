import { LOCALE, isSupportedLocale, type Locale } from '@/shared/config/locales';

export const DECK_LANGUAGE_AUTO = 'auto';

export type DeckLanguage = typeof DECK_LANGUAGE_AUTO | Locale;

const CYRILLIC = /\p{Script=Cyrillic}/u;

export const isAutoLanguage = (value: string): value is typeof DECK_LANGUAGE_AUTO =>
  value === DECK_LANGUAGE_AUTO;

export const detectLanguage = (source: string | null, fallback: Locale): Locale => {
  if (source === null) {
    return fallback;
  }

  const trimmed = source.trim();

  if (trimmed.length === 0) {
    return fallback;
  }

  return CYRILLIC.test(trimmed) ? LOCALE.RU : LOCALE.EN;
};

export const toDeckLanguage = (value: string): DeckLanguage => {
  if (isAutoLanguage(value) || isSupportedLocale(value)) {
    return value;
  }

  return DECK_LANGUAGE_AUTO;
};

export const resolveDeckLanguage = (
  language: string,
  source: string | null,
  fallback: Locale,
): string => {
  if (isAutoLanguage(language)) {
    return detectLanguage(source, fallback);
  }

  return isSupportedLocale(language) ? language : fallback;
};
