import { describe, expect, it } from 'vitest';

import type { DeckSummary } from '@/entities/deck';

import { filterDecks } from './filter-decks';

const deck = (title: string): DeckSummary => ({
  id: title,
  title,
  description: null,
  sourceKind: 'manual',
  updatedAt: 0,
  totalCards: 0,
  dueCards: 0,
});

const DECKS = [
  deck('Дорожные знаки'),
  deck('Кости черепа'),
  deck('Spanish for travel'),
  deck('ЁЛКА и праздники'),
];

describe('filterDecks', () => {
  it('returns every deck for an empty query', () => {
    expect(filterDecks(DECKS, '')).toHaveLength(DECKS.length);
  });

  it('returns every deck for a query that is only whitespace', () => {
    expect(filterDecks(DECKS, '   ')).toHaveLength(DECKS.length);
  });

  it('ignores case in both directions', () => {
    expect(filterDecks(DECKS, 'ДОРОЖНЫЕ')).toHaveLength(1);
    expect(filterDecks(DECKS, 'spanish')).toHaveLength(1);
    expect(filterDecks(DECKS, 'ёлка')).toHaveLength(1);
  });

  it('matches a fragment inside the title, not only its start', () => {
    expect(filterDecks(DECKS, 'знаки')).toHaveLength(1);
    expect(filterDecks(DECKS, 'for')).toHaveLength(1);
  });

  it('ignores padding around the query', () => {
    expect(filterDecks(DECKS, '  черепа  ')).toHaveLength(1);
  });

  it('returns nothing when no title matches', () => {
    expect(filterDecks(DECKS, 'биология')).toHaveLength(0);
  });

  it('keeps the original order of the decks it keeps', () => {
    const result = filterDecks([deck('аб'), deck('б'), deck('абв')], 'б');

    expect(result.map((item) => item.title)).toEqual(['аб', 'б', 'абв']);
  });

  it('leaves the input untouched', () => {
    const input = [...DECKS];

    filterDecks(input, 'знаки');

    expect(input).toHaveLength(DECKS.length);
  });

  it('handles an empty deck list', () => {
    expect(filterDecks([], 'что угодно')).toHaveLength(0);
  });
});
