import {
  ALWAYS_GENERATABLE_TYPES,
  CAPABILITY_GATED_TYPES,
  GENERATABLE_TYPES,
  type GeneratableType,
  type NoteType,
} from '@/shared/config';

export const toOfferedTypes = (
  serverTypes: readonly string[] | undefined,
): readonly GeneratableType[] => {
  if (serverTypes === undefined) {
    return ALWAYS_GENERATABLE_TYPES;
  }

  const available = new Set(serverTypes);

  return [
    ...ALWAYS_GENERATABLE_TYPES,
    ...CAPABILITY_GATED_TYPES.filter((type) => available.has(type)),
  ];
};

export const toggleNoteType = (
  current: readonly NoteType[],
  value: NoteType,
): readonly NoteType[] => {
  const selected = new Set(current);

  if (selected.has(value)) {
    if (selected.size <= 1) {
      return current;
    }

    selected.delete(value);
  } else {
    selected.add(value);
  }

  return GENERATABLE_TYPES.filter((type) => selected.has(type));
};
