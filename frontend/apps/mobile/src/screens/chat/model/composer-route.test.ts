import { TOPIC_LENGTH } from '@/shared/config';
import { describe, expect, it } from 'vitest';

import { canSubmitComposer, resolveComposerRoute } from './composer-route';

describe('resolveComposerRoute', () => {
  it('treats ordinary words as a topic', () => {
    expect(resolveComposerRoute('дорожные знаки')).toEqual({
      kind: 'topic',
      topic: 'дорожные знаки',
    });
  });

  it('trims the topic it returns', () => {
    expect(resolveComposerRoute('  road signs  ')).toEqual({ kind: 'topic', topic: 'road signs' });
  });

  it('refuses a topic shorter than the minimum', () => {
    expect(resolveComposerRoute('ab')).toBeNull();
  });

  it('refuses whitespace only', () => {
    expect(resolveComposerRoute('    ')).toBeNull();
  });

  it('accepts a topic of exactly the maximum length', () => {
    expect(resolveComposerRoute('a'.repeat(TOPIC_LENGTH.MAX))).not.toBeNull();
  });

  it('refuses a topic one character past the maximum', () => {
    expect(resolveComposerRoute('a'.repeat(TOPIC_LENGTH.MAX + 1))).toBeNull();
  });

  it('sends an article link down the article branch', () => {
    expect(resolveComposerRoute('https://example.com/post')).toEqual({
      kind: 'article',
      url: 'https://example.com/post',
    });
  });

  it('sends a youtube link down the recording branch, not the article one', () => {
    expect(resolveComposerRoute('https://youtu.be/abc123')).toEqual({
      kind: 'recordingUrl',
      url: 'https://youtu.be/abc123',
    });

    expect(resolveComposerRoute('https://www.youtube.com/watch?v=abc123')?.kind).toBe(
      'recordingUrl',
    );
  });

  it('keeps a long link even though it is past the topic limit', () => {
    const url = `https://example.com/${'a'.repeat(TOPIC_LENGTH.MAX)}`;

    expect(resolveComposerRoute(url)).toEqual({ kind: 'article', url });
  });

  it('treats a word that merely looks domain-like as a topic', () => {
    expect(resolveComposerRoute('example.com')).toEqual({ kind: 'topic', topic: 'example.com' });
  });

  it('treats a link without a scheme as a topic', () => {
    expect(resolveComposerRoute('www.example.com/post')?.kind).toBe('topic');
  });
});

describe('canSubmitComposer', () => {
  it('refuses a topic shorter than the minimum in a new thread', () => {
    expect(canSubmitComposer('ab', false)).toBe(false);
  });

  it('refuses a topic past the maximum in a new thread', () => {
    expect(canSubmitComposer('a'.repeat(TOPIC_LENGTH.MAX + 1), false)).toBe(false);
  });

  it('accepts a topic of exactly the maximum length in a new thread', () => {
    expect(canSubmitComposer('a'.repeat(TOPIC_LENGTH.MAX), false)).toBe(true);
  });

  it('accepts a link longer than the topic maximum in a new thread', () => {
    expect(canSubmitComposer(`https://example.com/${'a'.repeat(TOPIC_LENGTH.MAX)}`, false)).toBe(
      true,
    );
  });

  it('refuses whitespace only', () => {
    expect(canSubmitComposer('    ', false)).toBe(false);
    expect(canSubmitComposer('    ', true)).toBe(false);
  });

  it('puts no maximum on a follow-up message in an open thread', () => {
    expect(canSubmitComposer('a'.repeat(TOPIC_LENGTH.MAX + 1), true)).toBe(true);
  });

  it('still refuses a follow-up shorter than the minimum', () => {
    expect(canSubmitComposer('ab', true)).toBe(false);
  });
});
