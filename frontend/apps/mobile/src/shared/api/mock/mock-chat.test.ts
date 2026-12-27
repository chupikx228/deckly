import {
  CHAT_LIMIT,
  CHAT_REPLY_KIND,
  CHAT_ROLE,
  ERROR_CODE,
  NOTE_TYPE,
  chatTurnReplySchema,
  type ChatNote,
  type ChatTurnRequest,
  type ErrorCode,
} from '@deckly/api-contract';
import { describe, expect, it } from 'vitest';

import { ApiError } from '../errors';
import { MOCK_CHAT_MARKER, createMockChatReply } from './mock-chat';

const noteId = (index: number): string =>
  `b1a2c3d4-e5f6-4a7b-8c9d-${index.toString().padStart(12, '0')}`;

const makeNote = (index: number, overrides: Partial<ChatNote> = {}): ChatNote => ({
  id: noteId(index),
  noteType: NOTE_TYPE.BASIC,
  fields: { front: `Question ${index}`, back: `Answer ${index}` },
  ...overrides,
});

const makeNotes = (count: number): ChatNote[] =>
  Array.from({ length: count }, (_unused, index) => makeNote(index));

const makeRequest = (text: string, overrides: Partial<ChatTurnRequest> = {}): ChatTurnRequest => ({
  deck: { title: 'Capitals', language: 'en' },
  turns: [{ role: CHAT_ROLE.USER, text }],
  notes: makeNotes(3),
  ...overrides,
});

const codeOf = (request: ChatTurnRequest): ErrorCode | null => {
  try {
    createMockChatReply(request);
  } catch (error) {
    if (error instanceof ApiError) {
      return error.code;
    }

    throw error;
  }

  return null;
};

const revisionOf = (request: ChatTurnRequest) => {
  const reply = createMockChatReply(request);

  if (reply.kind !== CHAT_REPLY_KIND.REVISE) {
    throw new Error(`expected a revision, got ${reply.kind}`);
  }

  return reply;
};

describe('createMockChatReply', () => {
  it.each([
    ['hello', CHAT_REPLY_KIND.MESSAGE],
    [MOCK_CHAT_MARKER.CLARIFY, CHAT_REPLY_KIND.CLARIFY],
    [MOCK_CHAT_MARKER.REVISE, CHAT_REPLY_KIND.REVISE],
    [MOCK_CHAT_MARKER.SKIP, CHAT_REPLY_KIND.REVISE],
  ])('answers "%s" with a contract-valid %s', (text, kind) => {
    const reply = createMockChatReply(makeRequest(text));

    expect(chatTurnReplySchema.parse(reply)).toEqual(reply);
    expect(reply.kind).toBe(kind);
  });

  it('keeps a message valid for the longest title', () => {
    const deck = { title: 'a'.repeat(5_000), language: 'en' };
    const reply = createMockChatReply(makeRequest('hello', { deck }));

    expect(chatTurnReplySchema.safeParse(reply).success).toBe(true);
  });

  it('returns only the 2 editable notes out of 30, under the ids they were sent with', () => {
    const editableNoteIds = [noteId(6), noteId(17)];
    const reply = revisionOf(
      makeRequest(MOCK_CHAT_MARKER.REVISE, { notes: makeNotes(30), editableNoteIds }),
    );

    expect(reply.notes.map((note) => note.id)).toEqual(editableNoteIds);
    expect(reply.skippedNoteIds).toEqual([]);
  });

  it('reports a refused note as skipped rather than dropping it silently', () => {
    const reply = revisionOf(makeRequest(MOCK_CHAT_MARKER.SKIP));

    expect(reply.notes.map((note) => note.id)).toEqual([noteId(0)]);
    expect(reply.skippedNoteIds).toEqual([noteId(1)]);
  });

  it('answers with an empty revision when no note was sent', () => {
    const reply = revisionOf(makeRequest(MOCK_CHAT_MARKER.REVISE, { notes: [] }));

    expect(reply).toEqual({ kind: CHAT_REPLY_KIND.REVISE, notes: [], skippedNoteIds: [] });
  });

  it('changes one field and keeps the type and the cloze markers', () => {
    const fields = { text: '{{c1::Paris}} is in {{c2::France}}', extra: 'Europe' };
    const notes = [makeNote(1, { noteType: NOTE_TYPE.CLOZE, fields })];
    const [revised] = revisionOf(makeRequest(MOCK_CHAT_MARKER.REVISE, { notes })).notes;

    expect(revised?.noteType).toBe(NOTE_TYPE.CLOZE);
    expect(revised?.fields.text).not.toBe(fields.text);
    expect(revised?.fields.text).toContain(fields.text);
    expect(revised?.fields.extra).toBe(fields.extra);
  });

  it('reads the marker from the last turn only', () => {
    const turns = [
      { role: CHAT_ROLE.USER, text: MOCK_CHAT_MARKER.REJECTED },
      { role: CHAT_ROLE.USER, text: 'hello' },
    ];

    expect(createMockChatReply(makeRequest('', { turns })).kind).toBe(CHAT_REPLY_KIND.MESSAGE);
  });

  it.each([
    [MOCK_CHAT_MARKER.TOO_LARGE, ERROR_CODE.CHAT_TURN_TOO_LARGE],
    [MOCK_CHAT_MARKER.REJECTED, ERROR_CODE.TOPIC_REJECTED],
    [MOCK_CHAT_MARKER.RATE_LIMITED, ERROR_CODE.RATE_LIMITED],
    [MOCK_CHAT_MARKER.UNAVAILABLE, ERROR_CODE.UPSTREAM_UNAVAILABLE],
  ])('fails a turn marked "%s" with %s', (marker, code) => {
    expect(codeOf(makeRequest(`Please ${marker.toUpperCase()}`))).toBe(code);
  });
});

describe('createMockChatReply limits', () => {
  const turnsOf = (count: number) =>
    Array.from({ length: count }, () => ({ role: CHAT_ROLE.USER, text: 'hi' }));
  const noteOf = (length: number): ChatNote[] => [
    makeNote(1, {
      noteType: NOTE_TYPE.MULTIPLE_CHOICE,
      fields: { question: 'q', answer: 'a', distractors: ['b', 'c'.repeat(length - 3)] },
    }),
  ];
  const totalOf = (length: number): Partial<ChatTurnRequest> => ({
    deck: { title: 'a'.repeat(length - 2), language: 'en' },
    turns: turnsOf(1),
    notes: [],
  });

  it.each<[string, (size: number) => Partial<ChatTurnRequest>, number]>([
    ['turns', (size) => ({ turns: turnsOf(size) }), CHAT_LIMIT.TURNS],
    [
      'characters in a turn',
      (size) => ({ turns: [{ role: CHAT_ROLE.USER, text: 'a'.repeat(size) }] }),
      CHAT_LIMIT.TURN_LENGTH,
    ],
    ['notes', (size) => ({ notes: makeNotes(size) }), CHAT_LIMIT.NOTES],
    ['characters in a note', (size) => ({ notes: noteOf(size) }), CHAT_LIMIT.NOTE_LENGTH],
    ['characters in total', totalOf, CHAT_LIMIT.TOTAL_LENGTH],
  ])('accepts the most %s and refuses one more', (_name, build, limit) => {
    expect(codeOf(makeRequest('hi', build(limit)))).toBeNull();
    expect(codeOf(makeRequest('hi', build(limit + 1)))).toBe(ERROR_CODE.CHAT_TURN_TOO_LARGE);
  });

  it('counts a character outside the BMP as two', () => {
    const emoji = (count: number) => makeRequest('\u{1F600}'.repeat(count));

    expect(codeOf(emoji(CHAT_LIMIT.TURN_LENGTH / 2))).toBeNull();
    expect(codeOf(emoji(CHAT_LIMIT.TURN_LENGTH / 2 + 1))).toBe(ERROR_CODE.CHAT_TURN_TOO_LARGE);
  });
});

describe('createMockChatReply validation', () => {
  it.each<[string, Partial<ChatTurnRequest>]>([
    ['no turns', { turns: [] }],
    ['a last turn from the assistant', { turns: [{ role: CHAT_ROLE.ASSISTANT, text: 'Hi' }] }],
    ['a blank turn', { turns: [{ role: CHAT_ROLE.USER, text: '  ' }] }],
    ['a blank deck title', { deck: { title: ' ', language: 'en' } }],
    ['a duplicate note id', { notes: [makeNote(1), makeNote(1)] }],
    ['an image occlusion note', { notes: [makeNote(1, { noteType: NOTE_TYPE.IMAGE_OCCLUSION })] }],
    ['an editable id that was not sent', { editableNoteIds: [noteId(99)] }],
    ['a repeated editable id', { editableNoteIds: [noteId(1), noteId(1)] }],
    ['an empty list of editable ids', { editableNoteIds: [] }],
  ])('refuses %s', (_name, overrides) => {
    expect(codeOf(makeRequest('hi', overrides))).toBe(ERROR_CODE.VALIDATION_FAILED);
  });
});
