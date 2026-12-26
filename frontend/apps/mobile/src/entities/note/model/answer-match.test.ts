import { describe, expect, it } from 'vitest';

import { isAnswerMatch } from './answer-match';

describe('isAnswerMatch', () => {
  it('accepts the exact answer', () => {
    expect(isAnswerMatch('Лобная кость', 'Лобная кость')).toBe(true);
  });

  it('ignores surrounding whitespace', () => {
    expect(isAnswerMatch('  Лобная кость \n', 'Лобная кость')).toBe(true);
  });

  it('ignores letter case', () => {
    expect(isAnswerMatch('ЛОБНАЯ КОСТЬ', 'лобная кость')).toBe(true);
  });

  it('collapses runs of whitespace inside the answer', () => {
    expect(isAnswerMatch('Лобная    кость', 'Лобная кость')).toBe(true);
  });

  it('treats a tab between words as a single space', () => {
    expect(isAnswerMatch('Лобная\tкость', 'Лобная кость')).toBe(true);
  });

  it('refuses a different answer', () => {
    expect(isAnswerMatch('Лобовая кость', 'Лобная кость')).toBe(false);
  });

  it('refuses an empty answer', () => {
    expect(isAnswerMatch('', 'Лобная кость')).toBe(false);
  });

  it('refuses an answer of whitespace alone', () => {
    expect(isAnswerMatch('   ', 'Лобная кость')).toBe(false);
  });

  it('refuses an answer of zero-width characters alone', () => {
    expect(isAnswerMatch('\u200B\u200C', 'Лобная кость')).toBe(false);
  });

  it('ignores zero-width characters pasted into a correct answer', () => {
    expect(isAnswerMatch('Лобная\u200Bкость', 'Лобная кость')).toBe(false);
    expect(isAnswerMatch('\u200BЛобная кость\u200B', 'Лобная кость')).toBe(true);
  });

  it('never matches when the stored answer is blank', () => {
    expect(isAnswerMatch('', '')).toBe(false);
    expect(isAnswerMatch('что угодно', '')).toBe(false);
  });

  it('keeps answers that differ only by a letter apart', () => {
    expect(isAnswerMatch('ежа', 'его')).toBe(false);
  });

  it('does not equate е and ё', () => {
    expect(isAnswerMatch('все', 'всё')).toBe(false);
  });
});
