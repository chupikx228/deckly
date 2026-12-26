import { appStorage, STORAGE_KEY } from '@/shared/lib';

export const readLastCelebratedDay = (): number | null => {
  const stored = appStorage.getNumber(STORAGE_KEY.STREAK_CELEBRATED);

  return stored === undefined ? null : stored;
};

export const isStreakCelebrated = (dayStart: number): boolean =>
  readLastCelebratedDay() === dayStart;

export const markStreakCelebrated = (dayStart: number): void => {
  appStorage.set(STORAGE_KEY.STREAK_CELEBRATED, dayStart);
};
