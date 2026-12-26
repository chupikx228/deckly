import { INSTRUCTIONS_MAX_LENGTH } from '@deckly/api-contract';
import { describe, expect, it } from 'vitest';

import { appendInstruction } from './chat-instructions';

describe('appendInstruction', () => {
  it('takes the first comment as the whole instruction', () => {
    expect(appendInstruction(null, 'focus on priority signs')).toBe('focus on priority signs');
  });

  it('joins a second comment onto the first', () => {
    expect(appendInstruction('focus on priority signs', 'skip the parking ones')).toBe(
      'focus on priority signs\nskip the parking ones',
    );
  });

  it('trims the comment it stores', () => {
    expect(appendInstruction(null, '  make it simpler  ')).toBe('make it simpler');
  });

  it('ignores a comment that is only whitespace', () => {
    expect(appendInstruction('make it simpler', '   ')).toBe('make it simpler');
  });

  it('ignores a whitespace-only comment on an empty instruction', () => {
    expect(appendInstruction(null, '\n\t ')).toBeNull();
  });

  it('keeps every comment while they fit the contract limit', () => {
    const result = appendInstruction('a'.repeat(400), 'b'.repeat(99));

    expect(result).toBe(`${'a'.repeat(400)}\n${'b'.repeat(99)}`);
    expect(result).toHaveLength(INSTRUCTIONS_MAX_LENGTH);
  });

  it('drops the oldest comment rather than overrun the limit', () => {
    const result = appendInstruction(`${'a'.repeat(400)}\n${'b'.repeat(99)}`, 'c'.repeat(50));

    expect(result).toBe(`${'b'.repeat(99)}\n${'c'.repeat(50)}`);
  });

  it('drops only as many old comments as it takes', () => {
    const latest = 'd'.repeat(INSTRUCTIONS_MAX_LENGTH - 5);
    const result = appendInstruction('a\nb\nc', latest);

    expect(result).toBe(`b\nc\n${latest}`);
    expect(result).toHaveLength(INSTRUCTIONS_MAX_LENGTH - 1);
  });

  it('keeps the newest comment even when it alone fills the limit', () => {
    const result = appendInstruction('earlier note', 'd'.repeat(INSTRUCTIONS_MAX_LENGTH));

    expect(result).toBe('d'.repeat(INSTRUCTIONS_MAX_LENGTH));
  });

  it('truncates a single comment that is longer than the limit', () => {
    const result = appendInstruction(null, 'd'.repeat(INSTRUCTIONS_MAX_LENGTH + 120));

    expect(result).toHaveLength(INSTRUCTIONS_MAX_LENGTH);
  });

  it('never returns more than the contract allows', () => {
    let current: string | null = null;

    for (let index = 0; index < 40; index += 1) {
      current = appendInstruction(current, `comment number ${index} `.repeat(3));
    }

    expect((current ?? '').length).toBeLessThanOrEqual(INSTRUCTIONS_MAX_LENGTH);
  });

  it('does not grow an empty line out of a stored instruction', () => {
    expect(appendInstruction('', 'make it simpler')).toBe('make it simpler');
  });
});
