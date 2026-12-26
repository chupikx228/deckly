export {
  formatDate,
  formatRelativeDate,
  formatDayTitle,
  formatWeekday,
  formatPercent,
  formatCount,
  describeInterval,
  INTERVAL_UNIT,
  type IntervalUnit,
  type IntervalDescriptor,
  describeLicense,
  LICENSE_KIND,
  type LicenseKind,
  type LicenseDescriptor,
} from './format';

export {
  getDayCutoff,
  getDayStart,
  getNextDayCutoff,
  toDayKey,
  DEFAULT_ROLLOVER_HOUR,
} from './date/day-cutoff';
export { useDayCutoff } from './date/use-day-cutoff';
export {
  STREAK_WEEK_LENGTH,
  toDayLookup,
  countStreakDays,
  buildStreakWeek,
  type DayLookup,
  type StreakDay,
} from './date/streak';

export { isLikelyArticleUrl, isRecordingUrl } from './url/article-url';
export { isHttpUrl } from './url/http-url';

export { createId } from './id';
export { useLocale } from './use-locale';
export { useBackHandler } from './use-back-handler';
export {
  DECK_LANGUAGE_AUTO,
  detectLanguage,
  isAutoLanguage,
  resolveDeckLanguage,
  toDeckLanguage,
  type DeckLanguage,
} from './language/deck-language';
export { useGoBack } from './use-go-back';
export { useKeyboardLift } from './use-keyboard-lift';

export { appStorage, zustandStorage, STORAGE_KEY, type StorageKey } from './storage/storage';
export { isWidgetBridgeSupported, writeWidgetSnapshot } from './widget/widget-bridge';
