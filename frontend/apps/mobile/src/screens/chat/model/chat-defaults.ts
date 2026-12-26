import { GENERATION, GENERATION_SOURCE, NOTE_TYPE } from '@/shared/config';
import type { ChatThreadDraft } from '@/shared/db';
import { DECK_LANGUAGE_AUTO } from '@/shared/lib/language/deck-language';

const TITLE_MAX_LENGTH = 60;

export const createDefaultDraft = (): ChatThreadDraft => ({
  sourceKind: GENERATION_SOURCE.TOPIC,
  topic: null,
  documentId: null,
  language: DECK_LANGUAGE_AUTO,
  cardCount: GENERATION.DEFAULT_CARD_COUNT,
  noteTypes: [NOTE_TYPE.BASIC],
  includeImages: false,
  instructions: null,
});

export const toThreadTitle = (text: string): string => {
  const normalized = text.trim().replace(/\s+/g, ' ');

  return normalized.length <= TITLE_MAX_LENGTH
    ? normalized
    : `${normalized.slice(0, TITLE_MAX_LENGTH).trimEnd()}…`;
};

export const fileThreadTitle = (filename: string): string => {
  const withoutExtension = filename.replace(/\.[^./\\]+$/, '');

  return toThreadTitle(withoutExtension.trim().length > 0 ? withoutExtension : filename);
};
