import type { DeckSummary } from '@/entities/deck';

export const WIDGET_DECK_LIMIT = 4;

export interface WidgetDeck {
  readonly id: string;
  readonly title: string;
  readonly due: number;
}

export interface WidgetBuilding {
  readonly id: string;
  readonly title: string;
}

export interface WidgetFacts {
  readonly due: number;
  readonly reviewedToday: number;
  readonly tomorrow: number;
  readonly decks: readonly WidgetDeck[];
  readonly building: readonly WidgetBuilding[];
}

export interface WidgetLabels {
  readonly today: string;
  readonly toReview: string;
  readonly already: string;
  readonly study: string;
  readonly dueList: string;
  readonly total: string;
  readonly allDone: string;
  readonly tomorrow: string;
  readonly building: string;
  readonly featuredDue: string;
}

export interface WidgetSnapshot extends WidgetFacts {
  readonly labels: WidgetLabels;
}

interface FactsInput {
  readonly summaries: readonly DeckSummary[];
  readonly reviewedToday: number;
  readonly tomorrow: number;
  readonly building: readonly WidgetBuilding[];
}

export const buildWidgetFacts = ({
  summaries,
  reviewedToday,
  tomorrow,
  building,
}: FactsInput): WidgetFacts => {
  const due = summaries.reduce((total, deck) => total + Math.max(0, deck.dueCards), 0);

  const decks = summaries
    .filter((deck) => deck.dueCards > 0)
    .map(({ id, title, dueCards }) => ({ id, title, due: dueCards }))
    .sort((left, right) => right.due - left.due)
    .slice(0, WIDGET_DECK_LIMIT);

  return {
    due,
    reviewedToday: Math.max(0, reviewedToday),
    tomorrow: Math.max(0, tomorrow),
    decks,
    building: building.slice(0, 1),
  };
};

export const widgetFeaturedDue = (facts: WidgetFacts): number => facts.decks[0]?.due ?? 0;
