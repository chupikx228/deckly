import { describe, expect, it } from 'vitest';

import { NOTE_TYPE } from '@/shared/config';

import {
  CARD_FACE_KIND,
  FORWARD_ORDINAL,
  REVERSE_ORDINAL,
  countNoteCards,
  deriveCardOrdinals,
  getCardFaces,
} from './card-templates';
import { parseTypedNote } from './note-fields';

const basic = parseTypedNote(NOTE_TYPE.BASIC, { front: 'dog', back: 'собака' });
const reversed = parseTypedNote(NOTE_TYPE.BASIC_REVERSED, { front: 'dog', back: 'собака' });
const cloze = parseTypedNote(NOTE_TYPE.CLOZE, {
  text: '{{c1::Paris}} is the capital of {{c2::France}}.',
});

const explained = parseTypedNote(NOTE_TYPE.BASIC, {
  front: 'dog',
  back: 'собака',
  extra: 'Ударение на первый слог',
});

describe('deriveCardOrdinals', () => {
  it('produces one card for a basic note', () => {
    expect(deriveCardOrdinals(basic)).toEqual([FORWARD_ORDINAL]);
  });

  it('produces two cards for a reversed note', () => {
    expect(deriveCardOrdinals(reversed)).toEqual([FORWARD_ORDINAL, REVERSE_ORDINAL]);
  });

  it('produces one card per cloze index', () => {
    expect(deriveCardOrdinals(cloze)).toEqual([1, 2]);
  });

  it('adds the reverse card only when addReverse is true', () => {
    const without = parseTypedNote(NOTE_TYPE.BASIC_OPTIONAL_REVERSED, {
      front: 'dog',
      back: 'собака',
    });
    const with_ = parseTypedNote(NOTE_TYPE.BASIC_OPTIONAL_REVERSED, {
      front: 'dog',
      back: 'собака',
      addReverse: true,
    });

    expect(deriveCardOrdinals(without)).toEqual([FORWARD_ORDINAL]);
    expect(deriveCardOrdinals(with_)).toEqual([FORWARD_ORDINAL, REVERSE_ORDINAL]);
  });

  it('produces one card per occlusion region', () => {
    const note = parseTypedNote(NOTE_TYPE.IMAGE_OCCLUSION, {
      imageId: 'img-1',
      regions: [
        { ordinal: 1, x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
        { ordinal: 2, x: 0.4, y: 0.4, width: 0.2, height: 0.2 },
      ],
    });

    expect(deriveCardOrdinals(note)).toEqual([1, 2]);
  });
});

describe('getCardFaces', () => {
  it('shows front then back on the forward card', () => {
    expect(getCardFaces(basic, FORWARD_ORDINAL)).toEqual({
      kind: CARD_FACE_KIND.TEXT,
      question: 'dog',
      answer: 'собака',
      hint: null,
    });
  });

  it('swaps the faces on the reverse card', () => {
    expect(getCardFaces(reversed, REVERSE_ORDINAL)).toEqual({
      kind: CARD_FACE_KIND.TEXT,
      question: 'собака',
      answer: 'dog',
      hint: null,
    });
  });

  it('hides only the targeted cloze deletion', () => {
    const faces = getCardFaces(cloze, 2);

    expect(faces.kind).toBe(CARD_FACE_KIND.TEXT);

    if (faces.kind !== CARD_FACE_KIND.TEXT) {
      return;
    }

    expect(faces.question).toContain('Paris');
    expect(faces.question).not.toContain('France');
    expect(faces.answer).toContain('France');
  });

  it('exposes the extra field as a hint', () => {
    const note = parseTypedNote(NOTE_TYPE.CLOZE, {
      text: '{{c1::1969}}',
      extra: 'Apollo 11',
    });

    expect(getCardFaces(note, 1).hint).toBe('Apollo 11');
  });

  it('returns no hint when the extra field is blank', () => {
    expect(getCardFaces(cloze, 1).hint).toBeNull();
  });
});

describe('getCardFaces for image occlusion', () => {
  const occlusion = parseTypedNote(NOTE_TYPE.IMAGE_OCCLUSION, {
    imageId: 'media-1',
    regions: [
      { ordinal: 1, x: 0, y: 0, width: 0.2, height: 0.2 },
      { ordinal: 4, x: 0.5, y: 0.5, width: 0.2, height: 0.2 },
    ],
    extra: 'The human heart',
  });

  it('reports the occlusion kind rather than empty text', () => {
    expect(getCardFaces(occlusion, 1).kind).toBe(CARD_FACE_KIND.OCCLUSION);
  });

  it('carries every region, not only the asked one, so the rest stay masked', () => {
    const faces = getCardFaces(occlusion, 1);

    expect(faces.kind === CARD_FACE_KIND.OCCLUSION && faces.regions).toHaveLength(2);
  });

  it('names the asked region by the card ordinal', () => {
    const faces = getCardFaces(occlusion, 4);

    expect(faces.kind === CARD_FACE_KIND.OCCLUSION && faces.askedOrdinal).toBe(4);
  });

  it('points at the image the note was built from', () => {
    const faces = getCardFaces(occlusion, 1);

    expect(faces.kind === CARD_FACE_KIND.OCCLUSION && faces.imageId).toBe('media-1');
  });

  it('exposes the extra field as a hint', () => {
    expect(getCardFaces(occlusion, 1).hint).toBe('The human heart');
  });

  it('produces one card per region, keeping non-consecutive ordinals', () => {
    expect(deriveCardOrdinals(occlusion)).toEqual([1, 4]);
  });
});

describe('countNoteCards', () => {
  it('counts one card for a basic note', () => {
    expect(countNoteCards(NOTE_TYPE.BASIC, { front: 'dog', back: 'собака' })).toBe(1);
  });

  it('counts both directions of a reversed note', () => {
    expect(countNoteCards(NOTE_TYPE.BASIC_REVERSED, { front: 'dog', back: 'собака' })).toBe(2);
  });

  it('counts one card per cloze deletion', () => {
    expect(countNoteCards(NOTE_TYPE.CLOZE, { text: '{{c1::a}} and {{c2::b}}' })).toBe(2);
  });

  it('counts nothing for fields that do not match the note type', () => {
    expect(countNoteCards(NOTE_TYPE.BASIC, { front: 'dog' })).toBe(0);
  });

  it('counts nothing for cloze text without a deletion', () => {
    expect(countNoteCards(NOTE_TYPE.CLOZE, { text: 'no markers here' })).toBe(0);
  });
});

describe('getCardFaces explanation', () => {
  it('shows the explanation of a basic note under its answer', () => {
    const faces = getCardFaces(explained, FORWARD_ORDINAL);

    expect(faces.hint).toBe('Ударение на первый слог');
  });

  it('keeps the explanation on the reverse card of a reversed note', () => {
    const note = parseTypedNote(NOTE_TYPE.BASIC_REVERSED, {
      front: 'dog',
      back: 'собака',
      extra: 'Ударение на первый слог',
    });

    expect(getCardFaces(note, REVERSE_ORDINAL).hint).toBe('Ударение на первый слог');
  });

  it('shows no explanation when a basic note leaves it blank', () => {
    const note = parseTypedNote(NOTE_TYPE.BASIC, { front: 'dog', back: 'собака', extra: '   ' });

    expect(getCardFaces(note, FORWARD_ORDINAL).hint).toBeNull();
  });
});

describe('getCardFaces for a type-in note', () => {
  const typeIn = parseTypedNote(NOTE_TYPE.BASIC_TYPE_IN, {
    front: 'Какая кость образует лоб?',
    back: 'Лобная кость',
    extra: 'Непарная кость мозгового отдела черепа',
  });

  it('asks for the answer to be typed instead of shown', () => {
    expect(getCardFaces(typeIn, FORWARD_ORDINAL).kind).toBe(CARD_FACE_KIND.TYPE_IN);
  });

  it('carries the question, the answer and the hint', () => {
    const faces = getCardFaces(typeIn, FORWARD_ORDINAL);

    if (faces.kind !== CARD_FACE_KIND.TYPE_IN) {
      throw new Error('expected a type-in face');
    }

    expect(faces.question).toBe('Какая кость образует лоб?');
    expect(faces.answer).toBe('Лобная кость');
    expect(faces.hint).toBe('Непарная кость мозгового отдела черепа');
  });

  it('never reverses, whatever ordinal it is asked for', () => {
    const faces = getCardFaces(typeIn, REVERSE_ORDINAL);

    if (faces.kind !== CARD_FACE_KIND.TYPE_IN) {
      throw new Error('expected a type-in face');
    }

    expect(faces.question).toBe('Какая кость образует лоб?');
  });

  it('produces exactly one card', () => {
    expect(deriveCardOrdinals(typeIn)).toEqual([FORWARD_ORDINAL]);
  });
});

describe('getCardFaces for a multiple-choice note', () => {
  const choice = parseTypedNote(NOTE_TYPE.MULTIPLE_CHOICE, {
    question: 'Какая кость лежит между глазницами?',
    answer: 'Решётчатая кость',
    distractors: ['Клиновидная кость', 'Скуловая кость', 'Нёбная кость'],
  });

  it('offers the answer among the distractors', () => {
    const faces = getCardFaces(choice, FORWARD_ORDINAL);

    if (faces.kind !== CARD_FACE_KIND.CHOICE) {
      throw new Error('expected a choice face');
    }

    expect(faces.options).toHaveLength(4);
    expect(faces.options).toContain('Решётчатая кость');
    expect(faces.options).toContain('Нёбная кость');
  });

  it('orders the options the same way every time', () => {
    const first = getCardFaces(choice, FORWARD_ORDINAL);
    const second = getCardFaces(choice, FORWARD_ORDINAL);

    if (first.kind !== CARD_FACE_KIND.CHOICE || second.kind !== CARD_FACE_KIND.CHOICE) {
      throw new Error('expected choice faces');
    }

    expect(first.options).toEqual(second.options);
  });

  it('does not always put the answer first', () => {
    const faces = getCardFaces(choice, FORWARD_ORDINAL);

    if (faces.kind !== CARD_FACE_KIND.CHOICE) {
      throw new Error('expected a choice face');
    }

    expect(faces.options[0]).not.toBe('Решётчатая кость');
  });

  it('keeps the answer available for marking the right option', () => {
    const faces = getCardFaces(choice, FORWARD_ORDINAL);

    if (faces.kind !== CARD_FACE_KIND.CHOICE) {
      throw new Error('expected a choice face');
    }

    expect(faces.answer).toBe('Решётчатая кость');
  });

  it('produces exactly one card', () => {
    expect(deriveCardOrdinals(choice)).toEqual([FORWARD_ORDINAL]);
  });
});
