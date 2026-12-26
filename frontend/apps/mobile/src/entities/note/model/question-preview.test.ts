import { describe, expect, it } from 'vitest';

import { NOTE_TYPE } from '@/shared/config';

import { toQuestionPreview, type NoteQuestionSource } from './question-preview';

const source = (
  noteType: NoteQuestionSource['noteType'],
  fields: Record<string, unknown>,
): NoteQuestionSource => ({ noteType, fields });

describe('toQuestionPreview', () => {
  it('returns null when there is no note', () => {
    expect(toQuestionPreview(undefined)).toBeNull();
  });

  it('returns the front of a basic note', () => {
    expect(
      toQuestionPreview(source(NOTE_TYPE.BASIC, { front: 'dog', back: 'собака', extra: '' })),
    ).toBe('dog');
  });

  it('returns null when the fields do not match the note type', () => {
    expect(toQuestionPreview(source(NOTE_TYPE.BASIC, { question: 'dog' }))).toBeNull();
  });

  it('returns null for a whitespace-only front', () => {
    expect(
      toQuestionPreview(source(NOTE_TYPE.BASIC, { front: '   ', back: 'x', extra: '' })),
    ).toBeNull();
  });

  it('returns null for an empty fields object', () => {
    expect(toQuestionPreview(source(NOTE_TYPE.BASIC, {}))).toBeNull();
  });

  it('returns the forward side of a reversed note, not the back', () => {
    expect(
      toQuestionPreview(
        source(NOTE_TYPE.BASIC_REVERSED, { front: 'dog', back: 'собака', extra: '' }),
      ),
    ).toBe('dog');
  });

  it('hides the first deletion of a cloze note instead of rendering ordinal zero', () => {
    const preview = toQuestionPreview(
      source(NOTE_TYPE.CLOZE, { text: 'Люди высадились на Луне в {{c1::1969}} году', extra: '' }),
    );

    expect(preview).not.toBeNull();
    expect(preview).not.toContain('1969');
  });

  it('returns null for a cloze note with no deletions', () => {
    expect(toQuestionPreview(source(NOTE_TYPE.CLOZE, { text: 'без пропусков', extra: '' }))).toBe(
      null,
    );
  });

  it('returns the question of a multiple choice note', () => {
    expect(
      toQuestionPreview(
        source(NOTE_TYPE.MULTIPLE_CHOICE, {
          question: 'Столица Франции?',
          answer: 'Париж',
          distractors: ['Рим', 'Мадрид'],
        }),
      ),
    ).toBe('Столица Франции?');
  });

  it('returns null for an image occlusion note, which has no question text', () => {
    expect(
      toQuestionPreview(
        source(NOTE_TYPE.IMAGE_OCCLUSION, {
          imageId: 'img-1',
          regions: [{ ordinal: 1, x: 0, y: 0, width: 0.5, height: 0.5 }],
          extra: '',
        }),
      ),
    ).toBeNull();
  });

  it('keeps a very long question intact for the view to truncate', () => {
    const front = 'я'.repeat(5000);

    expect(
      toQuestionPreview(source(NOTE_TYPE.BASIC, { front, back: 'x', extra: '' })),
    ).toHaveLength(5000);
  });
});
