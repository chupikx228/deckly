import type { DeckSummary } from '@/entities/deck';

export const filterDecks = (
  decks: readonly DeckSummary[],
  query: string,
): readonly DeckSummary[] => {
  const needle = query.trim().toLocaleLowerCase();

  if (needle.length === 0) {
    return decks;
  }

  return decks.filter((deck) => deck.title.toLocaleLowerCase().includes(needle));
};
