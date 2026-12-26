import { describe, expect, it } from 'vitest';

import { toBarHeight, WEEK_BAR } from './week-bars';

describe('toBarHeight', () => {
  it('draws a flat track for a day with no reviews', () => {
    expect(toBarHeight(0, 68)).toBe(WEEK_BAR.EMPTY_HEIGHT);
  });

  it('draws a flat track when the whole week is empty', () => {
    expect(toBarHeight(0, 0)).toBe(WEEK_BAR.EMPTY_HEIGHT);
  });

  it('fills the column on the busiest day', () => {
    expect(toBarHeight(68, 68)).toBe(WEEK_BAR.MAX_HEIGHT);
  });

  it('keeps a single review clearly taller than an empty day', () => {
    const one = toBarHeight(1, 68);

    expect(one).toBeGreaterThanOrEqual(WEEK_BAR.MIN_HEIGHT);
    expect(one).toBeGreaterThan(toBarHeight(0, 68) * 2);
  });

  it('separates small days that a linear scale would flatten', () => {
    const peak = 68;

    expect(toBarHeight(4, peak)).toBeGreaterThan(toBarHeight(1, peak));
    expect(toBarHeight(12, peak)).toBeGreaterThan(toBarHeight(4, peak));
  });

  it('never exceeds the column', () => {
    expect(toBarHeight(1000, 68)).toBe(WEEK_BAR.MAX_HEIGHT);
  });

  it('grows with the count for every day of a flat week', () => {
    const heights = [1, 2, 5, 9, 20, 40, 80].map((count) => toBarHeight(count, 80));

    expect(heights).toEqual([...heights].sort((left, right) => left - right));
  });

  it('survives a negative count without drawing upside down', () => {
    expect(toBarHeight(-5, 68)).toBe(WEEK_BAR.EMPTY_HEIGHT);
  });
});
