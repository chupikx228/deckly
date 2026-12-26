import { NOTE_TYPE, type NoteType } from '@deckly/api-contract';
import { CARD_STATE, RATING, RATING_ORDER, type CardState, type Rating } from '@deckly/srs';

export { NOTE_TYPE, CARD_STATE, RATING, RATING_ORDER };
export type { NoteType, CardState, Rating };

export const SUPPORTED_NOTE_TYPES: readonly NoteType[] = [
  NOTE_TYPE.BASIC,
  NOTE_TYPE.BASIC_REVERSED,
  NOTE_TYPE.CLOZE,
  NOTE_TYPE.IMAGE_OCCLUSION,
];

export const GENERATABLE_NOTE_TYPES: readonly NoteType[] = [
  NOTE_TYPE.BASIC,
  NOTE_TYPE.BASIC_REVERSED,
  NOTE_TYPE.CLOZE,
];

export const ALWAYS_GENERATABLE_TYPES = [
  NOTE_TYPE.BASIC,
  NOTE_TYPE.BASIC_REVERSED,
  NOTE_TYPE.CLOZE,
] as const;

export const CAPABILITY_GATED_TYPES = [NOTE_TYPE.IMAGE_OCCLUSION] as const;

export const GENERATABLE_TYPES = [...ALWAYS_GENERATABLE_TYPES, ...CAPABILITY_GATED_TYPES] as const;

export type GeneratableType = (typeof GENERATABLE_TYPES)[number];

export const NOTE_TYPE_LABEL_KEY = {
  [NOTE_TYPE.BASIC]: 'noteType.basic',
  [NOTE_TYPE.BASIC_REVERSED]: 'noteType.basic_reversed',
  [NOTE_TYPE.CLOZE]: 'noteType.cloze',
  [NOTE_TYPE.IMAGE_OCCLUSION]: 'noteType.image_occlusion',
} as const satisfies Record<GeneratableType, string>;

export const NOTE_TYPE_HINT_KEY = {
  [NOTE_TYPE.BASIC]: 'note.typeHintBasic',
  [NOTE_TYPE.BASIC_REVERSED]: 'note.typeHintReversed',
  [NOTE_TYPE.BASIC_TYPE_IN]: 'note.typeHintTypeIn',
  [NOTE_TYPE.CLOZE]: 'note.typeHintCloze',
  [NOTE_TYPE.IMAGE_OCCLUSION]: 'note.typeHintOcclusion',
} as const;
