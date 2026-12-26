import { describe, expect, it } from 'vitest';

import { toThreadTitle } from './chat-defaults';

const TITLE_MAX_LENGTH = 60;

describe('toThreadTitle', () => {
  it('trims surrounding whitespace', () => {
    expect(toThreadTitle('  дорожные знаки \n')).toBe('дорожные знаки');
  });

  it('collapses runs of whitespace into single spaces', () => {
    expect(toThreadTitle('кости\t\tчерепа\n\nи шеи')).toBe('кости черепа и шеи');
  });

  it('returns an empty string for blank input', () => {
    expect(toThreadTitle('   \n\t ')).toBe('');
  });

  it('keeps a title of exactly the maximum length intact', () => {
    const exact = 'a'.repeat(TITLE_MAX_LENGTH);

    expect(toThreadTitle(exact)).toBe(exact);
  });

  it('truncates one character past the maximum and marks the cut', () => {
    const title = toThreadTitle('a'.repeat(TITLE_MAX_LENGTH + 1));

    expect(title).toBe(`${'a'.repeat(TITLE_MAX_LENGTH)}…`);
    expect(title).toHaveLength(TITLE_MAX_LENGTH + 1);
  });

  it('does not leave a dangling space before the ellipsis', () => {
    const title = toThreadTitle(`${'a'.repeat(TITLE_MAX_LENGTH - 1)} bb`);

    expect(title).toBe(`${'a'.repeat(TITLE_MAX_LENGTH - 1)}…`);
  });
});
