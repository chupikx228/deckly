import { DECK_ACCENTS } from '@/shared/config';

const HASH_SEED = 31;
const HASH_MODULUS = 1000003;

export interface DeckAccent {
  readonly strip: string;
  readonly title: string;
}

export const toDeckAccentIndex = (deckId: string): number => {
  let hash = 0;

  for (let index = 0; index < deckId.length; index += 1) {
    hash = (hash * HASH_SEED + deckId.charCodeAt(index)) % HASH_MODULUS;
  }

  return hash % DECK_ACCENTS.dark.length;
};

export const toDeckAccent = (deckId: string, isDark: boolean): DeckAccent => {
  const palette = isDark ? DECK_ACCENTS.dark : DECK_ACCENTS.light;
  const accent = palette[toDeckAccentIndex(deckId)];

  return accent ?? palette[0];
};
