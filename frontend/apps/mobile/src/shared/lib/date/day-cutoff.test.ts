import { describe, expect, it } from 'vitest';

import { getDayCutoff, getDayStart, getNextDayCutoff, toDayKey } from './day-cutoff';

const at = (hour: number, minute = 0): number =>
  new Date(2026, 7, 14, hour, minute, 0, 0).getTime();

describe('getDayCutoff', () => {
  it('rolls over to the next day once the rollover hour has passed', () => {
    const cutoff = new Date(getDayCutoff(at(10)));

    expect(cutoff.getDate()).toBe(15);
    expect(cutoff.getHours()).toBe(4);
  });

  it('uses today when the time is before the rollover hour', () => {
    const cutoff = new Date(getDayCutoff(at(2)));

    expect(cutoff.getDate()).toBe(14);
    expect(cutoff.getHours()).toBe(4);
  });

  it('treats the rollover hour itself as the start of a new day', () => {
    expect(getDayCutoff(at(4))).toBe(getDayCutoff(at(10)));
    expect(getDayCutoff(at(3, 59))).toBeLessThan(getDayCutoff(at(4)));
  });

  it('honours a custom rollover hour', () => {
    expect(new Date(getDayCutoff(at(10), 12)).getHours()).toBe(12);
  });
});

describe('getDayStart', () => {
  it('sits exactly one day before the cutoff', () => {
    const now = at(10);

    expect(getDayCutoff(now) - getDayStart(now)).toBe(24 * 60 * 60 * 1000);
  });
});

describe('getNextDayCutoff', () => {
  it('moves a cutoff to the same hour on the following day', () => {
    const next = new Date(getNextDayCutoff(getDayCutoff(at(10))));

    expect(next.getDate()).toBe(16);
    expect(next.getHours()).toBe(4);
  });

  it('crosses a month boundary', () => {
    const lastOfAugust = new Date(2026, 7, 31, 4, 0, 0, 0).getTime();
    const next = new Date(getNextDayCutoff(lastOfAugust));

    expect(next.getMonth()).toBe(8);
    expect(next.getDate()).toBe(1);
  });

  it('keeps the wall-clock hour across a daylight saving change', () => {
    const beforeChange = new Date(2026, 9, 24, 4, 0, 0, 0).getTime();

    expect(new Date(getNextDayCutoff(beforeChange)).getHours()).toBe(4);
  });

  it('honours a custom rollover hour', () => {
    expect(new Date(getNextDayCutoff(at(4), 12)).getHours()).toBe(12);
  });
});

describe('toDayKey', () => {
  it('writes the day the rollover assigns, zero padded', () => {
    expect(toDayKey(at(10))).toBe('2026-08-14');
  });

  it('puts the hours before the rollover on the day before', () => {
    expect(toDayKey(at(2))).toBe('2026-08-13');
  });

  it('gives one key to every moment of the same streak day', () => {
    expect(toDayKey(at(4))).toBe(toDayKey(at(23, 59)));
  });

  it('is stable when applied to its own day start', () => {
    expect(toDayKey(getDayStart(at(10)))).toBe(toDayKey(at(10)));
  });

  it('honours a custom rollover hour', () => {
    expect(toDayKey(at(10), 12)).toBe('2026-08-13');
  });
});
