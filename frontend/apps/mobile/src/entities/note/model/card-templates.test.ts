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
