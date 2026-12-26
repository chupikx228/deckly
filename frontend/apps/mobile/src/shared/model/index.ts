export {
  useSettingsStore,
  useDailyLimits,
  selectTheme,
  selectLocale,
  THEME_PREFERENCE,
  type ThemePreference,
  type DailyLimits,
} from './settings-store';

export { readLastCelebratedDay, isStreakCelebrated, markStreakCelebrated } from './streak-gate';
