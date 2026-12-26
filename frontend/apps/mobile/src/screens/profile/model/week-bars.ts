export const WEEK_BAR = {
  MAX_HEIGHT: 84,
  EMPTY_HEIGHT: 4,
  MIN_HEIGHT: 10,
} as const;

export const toBarHeight = (count: number, peak: number): number => {
  if (count <= 0) {
    return WEEK_BAR.EMPTY_HEIGHT;
  }

  if (peak <= count) {
    return WEEK_BAR.MAX_HEIGHT;
  }

  const ratio = Math.sqrt(count) / Math.sqrt(peak);

  return Math.max(Math.round(ratio * WEEK_BAR.MAX_HEIGHT), WEEK_BAR.MIN_HEIGHT);
};
