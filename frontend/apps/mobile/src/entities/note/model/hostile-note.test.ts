import { describe, expect, it } from 'vitest';

import { NOTE_TYPE } from '@/shared/config';

import { parseClozeDeletions, validateClozeText, getClozeIndices } from './cloze';
import { safeParseTypedNote } from './note-fields';

const basicFields = { front: 'water', back: 'вода', extra: '' };

describe('a note whose fields do not match its declared type', () => {
  it('refuses basic fields declared as cloze', () => {
    expect(safeParseTypedNote(NOTE_TYPE.CLOZE, basicFields)).toBeNull();
  });

  it('refuses cloze fields declared as basic', () => {
    expect(safeParseTypedNote(NOTE_TYPE.BASIC, { text: '{{c1::a}}', extra: '' })).toBeNull();
  });

  it('refuses multiple choice fields declared as basic', () => {
    expect(
      safeParseTypedNote(NOTE_TYPE.BASIC, {
        question: 'q',
        answer: 'a',
        distractors: ['b', 'c'],
      }),
    ).toBeNull();
  });

  it('refuses occlusion fields declared as multiple choice', () => {
    expect(
      safeParseTypedNote(NOTE_TYPE.MULTIPLE_CHOICE, {
        imageId: 'image-1',
        regions: [{ ordinal: 1, x: 0, y: 0, width: 0.5, height: 0.5 }],
        extra: '',
      }),
    ).toBeNull();
  });
});

describe('hostile scalars in a note payload', () => {
  it('refuses a field that arrives as a number', () => {
    expect(safeParseTypedNote(NOTE_TYPE.BASIC, { front: 42, back: 'вода', extra: '' })).toBeNull();
  });

  it('refuses a field that arrives as an object', () => {
    expect(
      safeParseTypedNote(NOTE_TYPE.BASIC, { front: { $ne: null }, back: 'вода', extra: '' }),
    ).toBeNull();
  });

  it('refuses a field that arrives as an array', () => {
    expect(
      safeParseTypedNote(NOTE_TYPE.BASIC, { front: ['a'], back: 'вода', extra: '' }),
    ).toBeNull();
  });

  it('refuses a null required field', () => {
    expect(
      safeParseTypedNote(NOTE_TYPE.BASIC, { front: null, back: 'вода', extra: '' }),
    ).toBeNull();
  });

  it('refuses a whitespace-only required field', () => {
    expect(
      safeParseTypedNote(NOTE_TYPE.BASIC, { front: '   \n\t ', back: 'вода', extra: '' }),
    ).toBeNull();
  });

  it('refuses a field made only of zero-width characters', () => {
    expect(
      safeParseTypedNote(NOTE_TYPE.BASIC, { front: '\u200B\u200C\u200D', back: 'вода', extra: '' }),
    ).toBeNull();
  });

  it('salvages an extra field of the wrong type instead of dropping the note', () => {
    expect(safeParseTypedNote(NOTE_TYPE.BASIC, { front: 'water', back: 'вода', extra: 7 })).toEqual(
      { noteType: NOTE_TYPE.BASIC, fields: { front: 'water', back: 'вода', extra: '' } },
    );
  });

  it('keeps a control character inside a field rather than truncating at it', () => {
    const front = 'before\u0000after';
    const parsed = safeParseTypedNote(NOTE_TYPE.BASIC, { front, back: 'вода', extra: '' });

    expect(parsed).toEqual({
      noteType: NOTE_TYPE.BASIC,
      fields: { front, back: 'вода', extra: '' },
    });
  });
});

describe('a multiple choice note the model got wrong', () => {
  const choice = (distractors: readonly unknown[]) => ({
    question: 'Which sign means yield?',
    answer: 'The inverted triangle',
    distractors,
  });

  it('refuses fewer than two distractors', () => {
    expect(safeParseTypedNote(NOTE_TYPE.MULTIPLE_CHOICE, choice(['The octagon']))).toBeNull();
  });

  it('refuses more than four distractors', () => {
    expect(
      safeParseTypedNote(NOTE_TYPE.MULTIPLE_CHOICE, choice(['a', 'b', 'c', 'd', 'e'])),
    ).toBeNull();
  });

  it('refuses a blank distractor', () => {
    expect(safeParseTypedNote(NOTE_TYPE.MULTIPLE_CHOICE, choice(['The octagon', '  ']))).toBeNull();
  });

  it('refuses a distractor that repeats the answer', () => {
    expect(
      safeParseTypedNote(
        NOTE_TYPE.MULTIPLE_CHOICE,
        choice(['The octagon', 'The inverted triangle']),
      ),
    ).toBeNull();
  });

  it('refuses two identical distractors', () => {
    expect(
      safeParseTypedNote(NOTE_TYPE.MULTIPLE_CHOICE, choice(['The octagon', 'The octagon'])),
    ).toBeNull();
  });
});

describe('cloze text the model got wrong', () => {
  it('refuses a blank index', () => {
    expect(validateClozeText('{{c0::Paris}}')).toBe('not_starting_at_one');
  });

  it('refuses an index so large it cannot be the first blank', () => {
    expect(validateClozeText('{{c99999999999999999999::Paris}}')).toBe('not_starting_at_one');
  });

  it('treats a duplicated index as one blank', () => {
    expect(getClozeIndices('{{c1::a}} and {{c1::b}}')).toEqual([1]);
    expect(validateClozeText('{{c1::a}} and {{c1::b}}')).toBeNull();
  });

  it('counts five hundred blanks without losing any', () => {
    const text = Array.from({ length: 500 }, (_, index) => `{{c${index + 1}::${index}}}`).join(' ');

    expect(getClozeIndices(text)).toHaveLength(500);
    expect(validateClozeText(text)).toBeNull();
  });

  it('swallows a nested marker into the outer answer rather than producing a broken card', () => {
    const deletions = parseClozeDeletions('{{c1::a {{c2::b}} }}');

    expect(deletions).toHaveLength(1);
    expect(deletions[0]?.index).toBe(1);
  });

  it('refuses an unclosed marker', () => {
    expect(validateClozeText('{{c1::Paris')).toBe('no_deletions');
  });

  it('keeps a blank with an empty answer out of the card count', () => {
    expect(getClozeIndices('{{c1::}}')).toEqual([1]);
  });
});
