import { describe, expect, it } from 'vitest';

import { NEW_LIMIT_BOUNDS, REVIEW_LIMIT_BOUNDS, isAtMax, isAtMin, stepLimit } from './daily-limits';

describe('stepLimit', () => {
  it('moves one step up and one step down from a value on the grid', () => {
    expect(stepLimit(20, 1, NEW_LIMIT_BOUNDS)).toBe(25);
    expect(stepLimit(20, -1, NEW_LIMIT_BOUNDS)).toBe(15);
  });

  it('snaps a value that sits between two steps to the nearer grid point', () => {
    expect(stepLimit(22, 1, NEW_LIMIT_BOUNDS)).toBe(25);
    expect(stepLimit(22, -1, NEW_LIMIT_BOUNDS)).toBe(20);
  });

  it('never goes below the minimum', () => {
    expect(stepLimit(0, -1, NEW_LIMIT_BOUNDS)).toBe(0);
    expect(stepLimit(3, -1, NEW_LIMIT_BOUNDS)).toBe(0);
  });

  it('never goes above the maximum', () => {
    expect(stepLimit(100, 1, NEW_LIMIT_BOUNDS)).toBe(100);
    expect(stepLimit(500, 1, REVIEW_LIMIT_BOUNDS)).toBe(500);
  });

  it('pulls a negative stored value back into range', () => {
    expect(stepLimit(-30, 1, NEW_LIMIT_BOUNDS)).toBe(0);
    expect(stepLimit(-30, -1, NEW_LIMIT_BOUNDS)).toBe(0);
  });

  it('falls back to the minimum when the stored value is not a number', () => {
    expect(stepLimit(Number.NaN, 1, NEW_LIMIT_BOUNDS)).toBe(0);
    expect(stepLimit(Number.POSITIVE_INFINITY, -1, REVIEW_LIMIT_BOUNDS)).toBe(0);
  });

  it('uses the coarser step for the review limit', () => {
    expect(stepLimit(200, 1, REVIEW_LIMIT_BOUNDS)).toBe(225);
    expect(stepLimit(200, -1, REVIEW_LIMIT_BOUNDS)).toBe(175);
  });

  it('reaches both bounds exactly from the default values', () => {
    expect(stepLimit(95, 1, NEW_LIMIT_BOUNDS)).toBe(100);
    expect(stepLimit(5, -1, NEW_LIMIT_BOUNDS)).toBe(0);
  });
});

describe('bound checks', () => {
  it('marks the ends of the range', () => {
    expect(isAtMin(0, NEW_LIMIT_BOUNDS)).toBe(true);
    expect(isAtMin(5, NEW_LIMIT_BOUNDS)).toBe(false);
    expect(isAtMax(100, NEW_LIMIT_BOUNDS)).toBe(true);
    expect(isAtMax(95, NEW_LIMIT_BOUNDS)).toBe(false);
  });

  it('treats an out-of-range stored value as already at the bound', () => {
    expect(isAtMin(-10, NEW_LIMIT_BOUNDS)).toBe(true);
    expect(isAtMax(400, NEW_LIMIT_BOUNDS)).toBe(true);
    expect(isAtMin(Number.NaN, NEW_LIMIT_BOUNDS)).toBe(true);
  });
});
