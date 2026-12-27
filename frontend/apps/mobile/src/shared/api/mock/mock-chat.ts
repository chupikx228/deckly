import {
  CHAT_LIMIT,
  CHAT_REPLY_KIND,
  CHAT_ROLE,
  NOTE_TYPE,
  type ChatNote,
  type ChatTurnReply,
  type ChatTurnRequest,
  type RevisedNote,
} from '@deckly/api-contract';

import type { ApiError } from '../errors';
import {
  chatRateLimited,
  chatRejected,
  chatTurnTooLarge,
  chatUnavailable,
  validationFailed,
} from './mock-errors';

export const MOCK_CHAT_MS = 1_600;

export const MOCK_CHAT_MARKER = {
  CLARIFY: 'clarify',
  REVISE: 'revise',
  SKIP: 'skip',
  TOO_LARGE: 'too large',
  REJECTED: 'reject',
  RATE_LIMITED: 'rate limit',
  UNAVAILABLE: 'unavailable',
} as const;

const MOCK_REVISED_NOTES = 2;
const MOCK_RATE_LIMIT_SECONDS = 1_800;
const MOCK_UNAVAILABLE_SECONDS = 5;
const MOCK_REVISION_SUFFIX = ' (revised)';

const REVISED_FIELD = {
  [NOTE_TYPE.BASIC]: 'front',
  [NOTE_TYPE.BASIC_REVERSED]: 'front',
  [NOTE_TYPE.BASIC_OPTIONAL_REVERSED]: 'front',
  [NOTE_TYPE.BASIC_TYPE_IN]: 'front',
  [NOTE_TYPE.CLOZE]: 'text',
  [NOTE_TYPE.MULTIPLE_CHOICE]: 'question',
  [NOTE_TYPE.IMAGE_OCCLUSION]: 'extra',
} as const satisfies Record<ChatNote['noteType'], string>;

const FAILURES: readonly (readonly [string, () => ApiError])[] = [
  [MOCK_CHAT_MARKER.TOO_LARGE, chatTurnTooLarge],
  [MOCK_CHAT_MARKER.REJECTED, chatRejected],
  [MOCK_CHAT_MARKER.RATE_LIMITED, () => chatRateLimited(MOCK_RATE_LIMIT_SECONDS)],
  [MOCK_CHAT_MARKER.UNAVAILABLE, () => chatUnavailable(MOCK_UNAVAILABLE_SECONDS)],
];

const sum = (lengths: readonly number[]): number =>
  lengths.reduce((total, length) => total + length, 0);

const textLength = (value: unknown): number => {
  if (typeof value === 'string') {
    return value.length;
  }

  return Array.isArray(value) ? sum(value.map(textLength)) : 0;
};

const noteLength = (note: ChatNote): number => sum(Object.values(note.fields).map(textLength));

const isTooLarge = ({ deck, turns, notes }: ChatTurnRequest): boolean => {
  const turnLengths = turns.map((turn) => turn.text.length);
  const noteLengths = notes.map(noteLength);

  return (
    turns.length > CHAT_LIMIT.TURNS ||
    notes.length > CHAT_LIMIT.NOTES ||
    turnLengths.some((length) => length > CHAT_LIMIT.TURN_LENGTH) ||
    noteLengths.some((length) => length > CHAT_LIMIT.NOTE_LENGTH) ||
    deck.title.length + sum(turnLengths) + sum(noteLengths) > CHAT_LIMIT.TOTAL_LENGTH
  );
};

const isBlank = (text: string): boolean => text.trim().length === 0;

const findInvalidReason = (request: ChatTurnRequest): string | null => {
  const { deck, turns, notes, editableNoteIds } = request;
  const sentIds = new Set(notes.map((note) => note.id));

  if (isBlank(deck.title) || turns.some((turn) => isBlank(turn.text))) {
    return 'The deck title and every turn must not be blank';
  }

  if (turns.at(-1)?.role !== CHAT_ROLE.USER) {
    return 'The last turn must be from the user';
  }

  if (sentIds.size !== notes.length) {
    return 'Note ids must be unique';
  }

  if (notes.some((note) => note.noteType === NOTE_TYPE.IMAGE_OCCLUSION)) {
    return 'An image occlusion note cannot be revised';
  }

  if (editableNoteIds === undefined) {
    return null;
  }

  return editableNoteIds.length > 0 &&
    new Set(editableNoteIds).size === editableNoteIds.length &&
    editableNoteIds.every((id) => sentIds.has(id))
    ? null
    : 'editableNoteIds must be unique ids of sent notes';
};

const reviseNote = ({ id, noteType, fields }: ChatNote): RevisedNote => {
  const key = REVISED_FIELD[noteType];
  const current = fields[key];

  return {
    id,
    noteType,
    fields: {
      ...fields,
      [key]: `${typeof current === 'string' ? current : ''}${MOCK_REVISION_SUFFIX}`,
    },
  };
};

const reviseReply = (request: ChatTurnRequest, isSkipping: boolean): ChatTurnReply => {
  const { notes, editableNoteIds } = request;
  const targets = notes
    .filter((note) => editableNoteIds === undefined || editableNoteIds.includes(note.id))
    .slice(0, MOCK_REVISED_NOTES);
  const revised = isSkipping ? targets.slice(0, 1) : targets;

  return {
    kind: CHAT_REPLY_KIND.REVISE,
    notes: revised.map(reviseNote),
    skippedNoteIds: targets.slice(revised.length).map((note) => note.id),
  };
};

export const createMockChatReply = (request: ChatTurnRequest): ChatTurnReply => {
  const invalidReason = findInvalidReason(request);

  if (invalidReason !== null) {
    throw validationFailed(invalidReason);
  }

  if (isTooLarge(request)) {
    throw chatTurnTooLarge();
  }

  const message = request.turns.at(-1)?.text.toLowerCase() ?? '';
  const failure = FAILURES.find(([marker]) => message.includes(marker));

  if (failure !== undefined) {
    throw failure[1]();
  }

  if (message.includes(MOCK_CHAT_MARKER.CLARIFY)) {
    return { kind: CHAT_REPLY_KIND.CLARIFY, text: 'Which cards should I change, and how?' };
  }

  const isSkipping = message.includes(MOCK_CHAT_MARKER.SKIP);

  if (isSkipping || message.includes(MOCK_CHAT_MARKER.REVISE)) {
    return reviseReply(request, isSkipping);
  }

  return {
    kind: CHAT_REPLY_KIND.MESSAGE,
    text: `This is a mock reply about "${request.deck.title.slice(0, 100)}".`,
  };
};
