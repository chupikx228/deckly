export const DEFAULT_ROLLOVER_HOUR = 4;

const DAY_MS = 24 * 60 * 60 * 1000;

export const getDayCutoff = (now: number, rolloverHour = DEFAULT_ROLLOVER_HOUR): number => {
  const date = new Date(now);
  const cutoff = new Date(now);

  cutoff.setHours(rolloverHour, 0, 0, 0);

  if (date.getHours() >= rolloverHour) {
    cutoff.setTime(cutoff.getTime() + DAY_MS);
  }

  return cutoff.getTime();
};

export const getDayStart = (now: number, rolloverHour = DEFAULT_ROLLOVER_HOUR): number =>
  getDayCutoff(now, rolloverHour) - DAY_MS;

export const getNextDayCutoff = (cutoff: number, rolloverHour = DEFAULT_ROLLOVER_HOUR): number => {
  const next = new Date(cutoff);

  next.setDate(next.getDate() + 1);
  next.setHours(rolloverHour, 0, 0, 0);

  return next.getTime();
};

const pad = (value: number): string => String(value).padStart(2, '0');

export const toDayKey = (timestamp: number, rolloverHour = DEFAULT_ROLLOVER_HOUR): string => {
  const start = new Date(getDayStart(timestamp, rolloverHour));

  return `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
};
