import { describe, expect, it } from 'vitest';

import { LOCALE } from '@/shared/config/locales';
import type { ChatThreadDraft } from '@/shared/db';

import { toGenerationRequest } from './to-generation-request';

const draft = (overrides: Partial<ChatThreadDraft> = {}): ChatThreadDraft => ({
  sourceKind: 'topic',
  topic: null,
  documentId: null,
  language: 'ru',
  cardCount: 30,
  noteTypes: ['basic'],
  includeImages: false,
  instructions: null,
  ...overrides,
});

describe('toGenerationRequest', () => {
  it('returns null when the draft names no source', () => {
    expect(toGenerationRequest(draft(), null, LOCALE.RU)).toBeNull();
  });

  it('sends a topic without a document id', () => {
    const request = toGenerationRequest(draft({ topic: 'Дорожные знаки' }), null, LOCALE.RU);

    expect(request).not.toBeNull();
    expect(request?.topic).toBe('Дорожные знаки');
    expect(request?.documentId).toBeUndefined();
  });

  it('sends a document id without a topic', () => {
    const request = toGenerationRequest(draft({ documentId: 'doc-1' }), null, LOCALE.RU);

    expect(request?.documentId).toBe('doc-1');
    expect(request?.topic).toBeUndefined();
  });

  it('never sends both a topic and a document id', () => {
    const request = toGenerationRequest(
      draft({ topic: 'Тема', documentId: 'doc-1' }),
      null,
      LOCALE.RU,
    );

    expect(request?.documentId).toBe('doc-1');
    expect(request?.topic).toBeUndefined();
  });

  it('turns absent optional fields into undefined rather than null', () => {
    const request = toGenerationRequest(draft({ topic: 'Тема' }), null, LOCALE.RU);

    expect(request?.instructions).toBeUndefined();
  });

  it('never sends a difficulty, since the app no longer asks for one', () => {
    const request = toGenerationRequest(draft({ topic: 'Тема' }), null, LOCALE.RU);

    expect(request).not.toHaveProperty('difficulty');
  });

  it('passes optional fields through when the draft carries them', () => {
    const request = toGenerationRequest(
      draft({ topic: 'Тема', instructions: 'покороче' }),
      null,
      LOCALE.RU,
    );

    expect(request?.instructions).toBe('покороче');
  });

  it('copies the note types instead of sharing the stored array', () => {
    const source = draft({ topic: 'Тема' });
    const request = toGenerationRequest(source, null, LOCALE.RU);

    expect(request?.noteTypes).toEqual(['basic']);
    expect(request?.noteTypes).not.toBe(source.noteTypes);
  });
});

describe('toGenerationRequest language', () => {
  it('reads the language from the topic when the draft says auto', () => {
    const request = toGenerationRequest(
      draft({ topic: 'Вулканы Исландии', language: 'auto' }),
      null,
      LOCALE.EN,
    );

    expect(request?.language).toBe(LOCALE.RU);
  });

  it('falls back to the thread title when there is no topic to read', () => {
    const request = toGenerationRequest(
      draft({ documentId: 'doc-1', language: 'auto' }),
      'Лекция по вулканологии',
      LOCALE.EN,
    );

    expect(request?.language).toBe(LOCALE.RU);
  });

  it('keeps an explicit choice over the language of the source', () => {
    const request = toGenerationRequest(
      draft({ topic: 'Вулканы Исландии', language: LOCALE.EN }),
      null,
      LOCALE.RU,
    );

    expect(request?.language).toBe(LOCALE.EN);
  });
});
