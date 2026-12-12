import { describe, expect, it } from 'vitest';

import {
  DEFAULT_REGION_SIZE,
  canRemoveRegion,
  MIN_REGION_SIZE,
  addRegion,
  moveRegion,
  nextOrdinal,
  removeRegion,
  replaceRegion,
  resizeRegion,
} from './geometry';

const region = (
  overrides: Partial<{ ordinal: number; x: number; y: number; width: number; height: number }> = {},
) => ({
  ordinal: 1,
  x: 0.2,
  y: 0.2,
  width: 0.3,
  height: 0.3,
  ...overrides,
});

describe('moveRegion', () => {
  it('moves by the delta when there is room', () => {
    expect(moveRegion(region(), 0.1, -0.1)).toMatchObject({ x: 0.30000000000000004, y: 0.1 });
  });

  it('stops at the left and top edge instead of going negative', () => {
    expect(moveRegion(region(), -1, -1)).toMatchObject({ x: 0, y: 0 });
  });

  it('keeps the whole box inside the right and bottom edge', () => {
    expect(moveRegion(region(), 1, 1)).toMatchObject({ x: 0.7, y: 0.7 });
  });

  it('leaves the size untouched', () => {
    const moved = moveRegion(region(), 0.4, 0.4);

    expect(moved.width).toBe(0.3);
    expect(moved.height).toBe(0.3);
  });
});

describe('resizeRegion', () => {
  it('grows by the delta', () => {
    expect(resizeRegion(region(), 0.2, 0.2)).toMatchObject({ width: 0.5, height: 0.5 });
  });

  it('refuses to shrink below the minimum, so a box cannot vanish', () => {
    expect(resizeRegion(region(), -1, -1)).toMatchObject({
      width: MIN_REGION_SIZE,
      height: MIN_REGION_SIZE,
    });
  });

  it('never inflates a generated box that is already below the minimum', () => {
    const tiny = region({ width: 0.01, height: 0.015 });

    expect(resizeRegion(tiny, 0, 0)).toMatchObject({ width: 0.01, height: 0.015 });
  });

  it('lets a box below the minimum grow normally', () => {
    expect(resizeRegion(region({ width: 0.01 }), 0.1, 0).width).toBeCloseTo(0.11);
  });

  it('cannot grow past the right and bottom edge', () => {
    expect(resizeRegion(region(), 1, 1)).toMatchObject({ width: 0.8, height: 0.8 });
  });

  it('leaves the position untouched', () => {
    const resized = resizeRegion(region(), 0.1, 0.1);

    expect(resized.x).toBe(0.2);
    expect(resized.y).toBe(0.2);
  });
});

describe('nextOrdinal', () => {
  it('starts at one for an empty list', () => {
    expect(nextOrdinal([])).toBe(1);
  });

  it('never reuses an ordinal that was removed, so other cards keep their history', () => {
    expect(nextOrdinal([region({ ordinal: 1 }), region({ ordinal: 7 })])).toBe(8);
  });

  it('ignores gaps rather than filling them', () => {
    expect(nextOrdinal([region({ ordinal: 3 })])).toBe(4);
  });
});

describe('addRegion', () => {
  it('appends a box with a fresh ordinal', () => {
    const added = addRegion([region({ ordinal: 4 })]);

    expect(added).toHaveLength(2);
    expect(added[1]?.ordinal).toBe(5);
  });

  it('keeps a new box fully inside the image however many already exist', () => {
    let regions = addRegion([]);

    for (let index = 0; index < 10; index += 1) {
      regions = addRegion(regions);
    }

    for (const added of regions) {
      expect(added.x + added.width).toBeLessThanOrEqual(1);
      expect(added.y + added.height).toBeLessThanOrEqual(1);
    }
  });

  it('gives the first box the default size', () => {
    expect(addRegion([])[0]).toMatchObject({
      width: DEFAULT_REGION_SIZE,
      height: DEFAULT_REGION_SIZE,
    });
  });
});

describe('replaceRegion', () => {
  it('replaces by ordinal and leaves the others alone', () => {
    const regions = [region({ ordinal: 1 }), region({ ordinal: 2, x: 0.5 })];

    expect(replaceRegion(regions, region({ ordinal: 2, x: 0.9 }))[1]?.x).toBe(0.9);
    expect(replaceRegion(regions, region({ ordinal: 2, x: 0.9 }))[0]?.x).toBe(0.2);
  });

  it('changes nothing when no ordinal matches', () => {
    const regions = [region({ ordinal: 1 })];

    expect(replaceRegion(regions, region({ ordinal: 9 }))).toEqual(regions);
  });
});

describe('canRemoveRegion', () => {
  it('refuses the last region, which would leave a note that cannot be saved', () => {
    expect(canRemoveRegion([region()])).toBe(false);
  });

  it('allows removing while more than one remains', () => {
    expect(canRemoveRegion([region({ ordinal: 1 }), region({ ordinal: 2 })])).toBe(true);
  });

  it('refuses an empty list', () => {
    expect(canRemoveRegion([])).toBe(false);
  });
});

describe('removeRegion', () => {
  it('drops only the named ordinal', () => {
    expect(removeRegion([region({ ordinal: 1 }), region({ ordinal: 2 })], 1)).toEqual([
      region({ ordinal: 2 }),
    ]);
  });

  it('leaves the list alone when the ordinal is not there', () => {
    expect(removeRegion([region({ ordinal: 1 })], 5)).toHaveLength(1);
  });
});
