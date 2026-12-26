import { INSTRUCTIONS_MAX_LENGTH } from '@deckly/api-contract';

const SEPARATOR = '\n';

export const appendInstruction = (current: string | null, addition: string): string | null => {
  const latest = addition.trim().slice(0, INSTRUCTIONS_MAX_LENGTH);

  if (latest.length === 0) {
    return current;
  }

  const existing = current === null ? [] : current.split(SEPARATOR).filter((part) => part !== '');
  const parts = [...existing, latest];

  while (parts.length > 1 && parts.join(SEPARATOR).length > INSTRUCTIONS_MAX_LENGTH) {
    parts.shift();
  }

  return parts.join(SEPARATOR);
};
