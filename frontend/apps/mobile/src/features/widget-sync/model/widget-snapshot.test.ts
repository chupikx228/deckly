import { describe, expect, it } from 'vitest';

import type { DeckSummary } from '@/entities/deck';

import { WIDGET_DECK_LIMIT, buildWidgetFacts, widgetFeaturedDue } from './widget-snapshot';

const summary = (id: string, dueCards: number, title = `deck ${id}`): DeckSummary => ({
  id,
  title,
  description: null,
  sourceKind: 'generated',
  updatedAt: 0,
  totalCards: 100,
  dueCards,
});

const facts = (summaries: readonly DeckSummary[], reviewedToday = 0, tomorrow = 0) =>
  buildWidgetFacts({ summaries, reviewedToday, tomorrow, building: [] });

describe('buildWidgetFacts', () => {
  it('reports nothing due when there are no decks', () => {
    const result = facts([]);

    expect(result.due).toBe(0);
    expect(result.decks).toEqual([]);
  });

  it('leaves out a deck that has nothing due', () => {
    const result = facts([summary('a', 0), summary('b', 3)]);

    expect(result.decks.map((deck) => deck.id)).toEqual(['b']);
    expect(result.due).toBe(3);
  });

  it('puts the deck with the most due cards first', () => {
    const result = facts([summary('a', 2), summary('b', 9), summary('c', 5)]);

    expect(result.decks.map((deck) => deck.id)).toEqual(['b', 'c', 'a']);
  });

  it('keeps at most the rows the widget can draw', () => {
    const many = Array.from({ length: WIDGET_DECK_LIMIT + 3 }, (_, index) =>
      summary(String(index), index + 1),
    );

    expect(facts(many).decks).toHaveLength(WIDGET_DECK_LIMIT);
  });

  it('sums every deck even past the rows it shows', () => {
    const many = Array.from({ length: WIDGET_DECK_LIMIT + 2 }, (_, index) =>
      summary(String(index), 10),
    );

    expect(facts(many).due).toBe((WIDGET_DECK_LIMIT + 2) * 10);
  });

  it('treats a negative due count as nothing due', () => {
    const result = facts([summary('a', -5), summary('b', 4)]);

    expect(result.due).toBe(4);
    expect(result.decks.map((deck) => deck.id)).toEqual(['b']);
  });

  it('never reports a negative reviewed or tomorrow count', () => {
    const result = facts([], -3, -7);

    expect(result.reviewedToday).toBe(0);
    expect(result.tomorrow).toBe(0);
  });

  it('shows a single building deck even when several are building', () => {
    const result = buildWidgetFacts({
      summaries: [],
      reviewedToday: 0,
      tomorrow: 0,
      building: [
        { id: 'x', title: 'first' },
        { id: 'y', title: 'second' },
      ],
    });

    expect(result.building).toEqual([{ id: 'x', title: 'first' }]);
  });
});

describe('widgetFeaturedDue', () => {
  it('is zero when no deck is due', () => {
    expect(widgetFeaturedDue(facts([]))).toBe(0);
  });

  it('follows the deck the widget features', () => {
    expect(widgetFeaturedDue(facts([summary('a', 2), summary('b', 9)]))).toBe(9);
  });
});
