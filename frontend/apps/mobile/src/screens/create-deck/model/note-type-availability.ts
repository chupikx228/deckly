import type { Health } from '@deckly/api-contract';

import {
  ALWAYS_GENERATABLE_TYPES,
  CAPABILITY_GATED_TYPES,
  type GeneratableType,
} from './wizard-options';

export const availableNoteTypes = (
  capabilities: Health['capabilities'],
): readonly GeneratableType[] => {
  if (capabilities === undefined) {
    return ALWAYS_GENERATABLE_TYPES;
  }

  const offered = [...ALWAYS_GENERATABLE_TYPES, ...CAPABILITY_GATED_TYPES].filter((type) =>
    capabilities.noteTypes.includes(type),
  );

  return offered.length === 0 ? ALWAYS_GENERATABLE_TYPES : offered;
};

export const retainAvailable = (
  selected: readonly GeneratableType[],
  available: readonly GeneratableType[],
): readonly GeneratableType[] => selected.filter((type) => available.includes(type));
