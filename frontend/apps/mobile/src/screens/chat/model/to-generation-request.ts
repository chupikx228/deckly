import type { GenerationRequest } from '@deckly/api-contract';

import type { Locale } from '@/shared/config';
import type { ChatThreadDraft } from '@/shared/db';
import { resolveDeckLanguage } from '@/shared/lib/language/deck-language';

export const toGenerationRequest = (
  draft: ChatThreadDraft,
  sourceHint: string | null,
  fallback: Locale,
): GenerationRequest | null => {
  const base = {
    language: resolveDeckLanguage(draft.language, draft.topic ?? sourceHint, fallback),
    cardCount: draft.cardCount,
    noteTypes: [...draft.noteTypes],
    includeImages: draft.includeImages,
    instructions: draft.instructions ?? undefined,
  };

  if (draft.documentId !== null) {
    return { ...base, documentId: draft.documentId };
  }

  if (draft.topic !== null) {
    return { ...base, topic: draft.topic };
  }

  return null;
};
