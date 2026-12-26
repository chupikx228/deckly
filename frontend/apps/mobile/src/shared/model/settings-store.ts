import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { DEFAULT_LOCALE, STUDY_DEFAULTS, type Locale } from '@/shared/config';
import { STORAGE_KEY, zustandStorage } from '@/shared/lib';

export const THEME_PREFERENCE = {
  SYSTEM: 'system',
  LIGHT: 'light',
  DARK: 'dark',
} as const;

export type ThemePreference = (typeof THEME_PREFERENCE)[keyof typeof THEME_PREFERENCE];

export interface DailyLimits {
  readonly dailyNewLimit: number;
  readonly dailyReviewLimit: number;
}

interface SettingsState {
  readonly theme: ThemePreference;
  readonly locale: Locale | null;
  readonly contentLanguage: Locale | null;
  readonly dailyNewLimit: number;
  readonly dailyReviewLimit: number;
  setTheme: (theme: ThemePreference) => void;
  setLocale: (locale: Locale) => void;
  setContentLanguage: (locale: Locale) => void;
  setDailyNewLimit: (limit: number) => void;
  setDailyReviewLimit: (limit: number) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      theme: THEME_PREFERENCE.SYSTEM,
      locale: null,
      contentLanguage: null,
      dailyNewLimit: STUDY_DEFAULTS.DAILY_NEW_LIMIT,
      dailyReviewLimit: STUDY_DEFAULTS.DAILY_REVIEW_LIMIT,
      setTheme: (theme) => {
        set({ theme });
      },
      setLocale: (locale) => {
        set({ locale });
      },
      setContentLanguage: (contentLanguage) => {
        set({ contentLanguage });
      },
      setDailyNewLimit: (dailyNewLimit) => {
        set({ dailyNewLimit });
      },
      setDailyReviewLimit: (dailyReviewLimit) => {
        set({ dailyReviewLimit });
      },
    }),
    {
      name: STORAGE_KEY.SETTINGS,
      storage: createJSONStorage(() => zustandStorage),
      partialize: (state) => ({
        theme: state.theme,
        locale: state.locale,
        contentLanguage: state.contentLanguage,
        dailyNewLimit: state.dailyNewLimit,
        dailyReviewLimit: state.dailyReviewLimit,
      }),
    },
  ),
);

export const selectTheme = (state: SettingsState): ThemePreference => state.theme;
export const selectLocale = (state: SettingsState): Locale => state.locale ?? DEFAULT_LOCALE;

export const useDailyLimits = (): DailyLimits => {
  const dailyNewLimit = useSettingsStore((state) => state.dailyNewLimit);
  const dailyReviewLimit = useSettingsStore((state) => state.dailyReviewLimit);

  return useMemo(() => ({ dailyNewLimit, dailyReviewLimit }), [dailyNewLimit, dailyReviewLimit]);
};
