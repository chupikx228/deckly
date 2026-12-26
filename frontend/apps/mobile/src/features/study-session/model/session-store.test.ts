import { beforeEach, describe, expect, it } from 'vitest';

import { CARD_STATE, NOTE_TYPE, RATING } from '@/shared/config';
import type { CardRow, NoteRow } from '@/shared/db';

import type { StudyCard } from './build-queue';
import { selectLapsed, toGradeTotals, useSessionStore } from './session-store';

const note: NoteRow = {
  id: 'note-1',
  deckId: 'deck-1',
  noteType: NOTE_TYPE.BASIC,
  fields: { front: 'a', back: 'b' },
  tags: [],
  sources: [],
  createdAt: 0,
  updatedAt: 0,
};

const makeCard = (id: string): StudyCard => ({
  note,
  card: {
    id,
    noteId: 'note-1',
    deckId: 'deck-1',
    templateOrdinal: 0,
    state: CARD_STATE.NEW,
    due: 0,
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    learningSteps: 0,
    reps: 0,
    lapses: 0,
    lastReviewedAt: null,
    isSuspended: false,
    createdAt: 0,
    updatedAt: 0,
  } satisfies CardRow,
});

const lapsedIds = (): string[] =>
  selectLapsed(useSessionStore.getState()).map((item) => item.card.id);

describe('session store lapses', () => {
  beforeEach(() => {
    useSessionStore.getState().reset();
  });

  it('records only the cards rated again', () => {
    const { start, advance } = useSessionStore.getState();

    start('deck-1', [makeCard('a'), makeCard('b'), makeCard('c')], 0);
    advance(RATING.AGAIN, 1);
    advance(RATING.GOOD, 2);
    advance(RATING.AGAIN, 3);

    expect(lapsedIds()).toEqual(['a', 'c']);
  });

  it('clears the lapses when a new session starts', () => {
    const { start, advance } = useSessionStore.getState();

    start('deck-1', [makeCard('a')], 0);
    advance(RATING.AGAIN, 1);
    start('deck-1', [makeCard('b')], 2);

    expect(lapsedIds()).toEqual([]);
  });

  it('ignores a rating sent after the queue is exhausted', () => {
    const { start, advance } = useSessionStore.getState();

    start('deck-1', [makeCard('a')], 0);
    advance(RATING.AGAIN, 1);
    advance(RATING.AGAIN, 2);

    expect(lapsedIds()).toEqual(['a']);
  });

  it('keeps a card that is rated again twice in one session', () => {
    const { start, advance } = useSessionStore.getState();

    start('deck-1', [makeCard('a'), makeCard('a')], 0);
    advance(RATING.AGAIN, 1);
    advance(RATING.AGAIN, 2);

    expect(lapsedIds()).toEqual(['a', 'a']);
  });
});

describe('toGradeTotals', () => {
  it('maps every rating onto its grade key', () => {
    const totals = toGradeTotals({
      [RATING.AGAIN]: 1,
      [RATING.HARD]: 2,
      [RATING.GOOD]: 3,
      [RATING.EASY]: 4,
    });

    expect(totals).toEqual({ again: 1, hard: 2, good: 3, easy: 4 });
  });
});
