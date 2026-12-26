const WHITESPACE = /\s+/g;
const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF]/g;

const normalize = (value: string): string =>
  value.replace(INVISIBLE, '').trim().toLocaleLowerCase().replace(WHITESPACE, ' ');

export const isAnswerMatch = (typed: string, answer: string): boolean => {
  const given = normalize(typed);

  return given.length > 0 && given === normalize(answer);
};
