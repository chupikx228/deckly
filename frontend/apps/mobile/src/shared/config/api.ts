export const API = {
  BASE_URL: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000/v1',
  TIMEOUT_MS: 15_000,
  USE_MOCK: process.env.EXPO_PUBLIC_API_MOCK !== 'false',
} as const;

export const CHAT = {
  TIMEOUT_MS: 24_000,
} as const;

export const GENERATION = {
  POLL_INTERVAL_MS: 2_000,
  TIMEOUT_MS: 11 * 60 * 1_000,
  HARD_TIMEOUT_MS: 18 * 60 * 1_000,
  MAX_POLL_RETRIES: 2,
  DEFAULT_CARD_COUNT: 30,
  MIN_CARD_COUNT: 5,
  MAX_CARD_COUNT: 200,
} as const;

export const TOPIC_LENGTH = {
  MIN: 3,
  MAX: 200,
} as const;

export const GENERATION_SOURCE = {
  TOPIC: 'topic',
  DOCUMENT: 'document',
  RECORDING: 'recording',
  ARTICLE: 'article',
} as const;

export type GenerationSource = (typeof GENERATION_SOURCE)[keyof typeof GENERATION_SOURCE];

export const CARD_COUNT_OPTIONS = [10, 20, 30, 50] as const;

export type CardCountOption = (typeof CARD_COUNT_OPTIONS)[number];

export const UPLOAD = {
  MAX_BYTES: 25 * 1024 * 1024,
  MAX_RECORDING_BYTES: 48 * 1024 * 1024,
  TIMEOUT_MS: 120_000,
} as const;

export const QUERY_DEFAULTS = {
  STALE_TIME_MS: 60_000,
  RETRY_COUNT: 2,
  MAX_RETRY_DELAY_MS: 30_000,
} as const;

export const STUDY_DEFAULTS = {
  DAILY_NEW_LIMIT: 20,
  DAILY_REVIEW_LIMIT: 200,
  TARGET_RETENTION: 0.9,
} as const;
