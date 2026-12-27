export const NOTE_TYPE = {
  BASIC: 'basic',
  BASIC_REVERSED: 'basic_reversed',
  BASIC_OPTIONAL_REVERSED: 'basic_optional_reversed',
  BASIC_TYPE_IN: 'basic_type_in',
  CLOZE: 'cloze',
  MULTIPLE_CHOICE: 'multiple_choice',
  IMAGE_OCCLUSION: 'image_occlusion',
} as const;

export type NoteType = (typeof NOTE_TYPE)[keyof typeof NOTE_TYPE];

export const SOURCE_KIND = {
  WEB: 'web',
  DOCUMENT: 'document',
  TRANSCRIPT: 'transcript',
} as const;

export type SourceKind = (typeof SOURCE_KIND)[keyof typeof SOURCE_KIND];

export const DOCUMENT_UNIT = {
  PAGE: 'page',
  SLIDE: 'slide',
} as const;

export type DocumentUnit = (typeof DOCUMENT_UNIT)[keyof typeof DOCUMENT_UNIT];

export const ARTICLE_URL_MAX_LENGTH = 2048;

export const RECORDING_URL_MAX_LENGTH = 2048;

export const INSTRUCTIONS_MAX_LENGTH = 500;

export const CHAT_ROLE = {
  USER: 'user',
  ASSISTANT: 'assistant',
} as const;

export type ChatRole = (typeof CHAT_ROLE)[keyof typeof CHAT_ROLE];

export const CHAT_REPLY_KIND = {
  MESSAGE: 'message',
  CLARIFY: 'clarify',
  REVISE: 'revise',
} as const;

export type ChatReplyKind = (typeof CHAT_REPLY_KIND)[keyof typeof CHAT_REPLY_KIND];

export const CHAT_LIMIT = {
  TURNS: 20,
  TURN_LENGTH: 1_000,
  NOTES: 30,
  NOTE_LENGTH: 2_000,
  TOTAL_LENGTH: 24_000,
  REVISED_NOTES: 10,
} as const;

export const DOCUMENT_CONTENT_TYPE = {
  PDF: 'application/pdf',
  PPTX: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  MP3: 'audio/mpeg',
  M4A: 'audio/mp4',
  WAV: 'audio/wav',
  MP4: 'video/mp4',
  MOV: 'video/quicktime',
  TXT: 'text/plain',
} as const;

export type DocumentContentType =
  (typeof DOCUMENT_CONTENT_TYPE)[keyof typeof DOCUMENT_CONTENT_TYPE];

export const GENERATABLE_DOCUMENT_TYPES: readonly DocumentContentType[] = [
  DOCUMENT_CONTENT_TYPE.PDF,
  DOCUMENT_CONTENT_TYPE.PPTX,
];

export const GENERATABLE_RECORDING_TYPES: readonly DocumentContentType[] = [
  DOCUMENT_CONTENT_TYPE.MP3,
  DOCUMENT_CONTENT_TYPE.M4A,
  DOCUMENT_CONTENT_TYPE.WAV,
  DOCUMENT_CONTENT_TYPE.MP4,
  DOCUMENT_CONTENT_TYPE.MOV,
];

export const DIFFICULTY = {
  BEGINNER: 'beginner',
  INTERMEDIATE: 'intermediate',
  ADVANCED: 'advanced',
} as const;

export type Difficulty = (typeof DIFFICULTY)[keyof typeof DIFFICULTY];

export const JOB_STATUS = {
  QUEUED: 'queued',
  RUNNING: 'running',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
} as const;

export type JobStatus = (typeof JOB_STATUS)[keyof typeof JOB_STATUS];

export const TERMINAL_JOB_STATUSES: readonly JobStatus[] = [
  JOB_STATUS.SUCCEEDED,
  JOB_STATUS.FAILED,
  JOB_STATUS.CANCELLED,
];

export const isTerminalJobStatus = (status: JobStatus | undefined): boolean =>
  status !== undefined && TERMINAL_JOB_STATUSES.includes(status);

export const JOB_STAGE = {
  PLANNING: 'planning',
  RETRIEVING_SOURCES: 'retrieving_sources',
  PARSING_SOURCES: 'parsing_sources',
  GENERATING_CARDS: 'generating_cards',
  FETCHING_MEDIA: 'fetching_media',
  FINALIZING: 'finalizing',
} as const;

export type JobStage = (typeof JOB_STAGE)[keyof typeof JOB_STAGE];

export const JOB_STAGE_ORDER = [
  JOB_STAGE.PLANNING,
  JOB_STAGE.RETRIEVING_SOURCES,
  JOB_STAGE.PARSING_SOURCES,
  JOB_STAGE.GENERATING_CARDS,
  JOB_STAGE.FETCHING_MEDIA,
  JOB_STAGE.FINALIZING,
] as const;

export const ERROR_CODE = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  TOPIC_REJECTED: 'TOPIC_REJECTED',
  RATE_LIMITED: 'RATE_LIMITED',
  JOB_NOT_FOUND: 'JOB_NOT_FOUND',
  JOB_ALREADY_TERMINAL: 'JOB_ALREADY_TERMINAL',
  IDEMPOTENCY_KEY_CONFLICT: 'IDEMPOTENCY_KEY_CONFLICT',
  PROVIDER_UNAVAILABLE: 'PROVIDER_UNAVAILABLE',
  NO_VALID_CONTENT: 'NO_VALID_CONTENT',
  GENERATION_FAILED: 'GENERATION_FAILED',
  DOCUMENT_UNREADABLE: 'DOCUMENT_UNREADABLE',
  DOCUMENT_ENCRYPTED: 'DOCUMENT_ENCRYPTED',
  DOCUMENT_HAS_NO_TEXT: 'DOCUMENT_HAS_NO_TEXT',
  DOCUMENT_REJECTED: 'DOCUMENT_REJECTED',
  DOCUMENT_REGENERATION_UNSUPPORTED: 'DOCUMENT_REGENERATION_UNSUPPORTED',
  DOCUMENT_NOT_SUPPORTED_FOR_GENERATION: 'DOCUMENT_NOT_SUPPORTED_FOR_GENERATION',
  UPSTREAM_UNAVAILABLE: 'UPSTREAM_UNAVAILABLE',
  DOCUMENT_NOT_FOUND: 'DOCUMENT_NOT_FOUND',
  DOCUMENT_TOO_LARGE: 'DOCUMENT_TOO_LARGE',
  UNSUPPORTED_DOCUMENT_TYPE: 'UNSUPPORTED_DOCUMENT_TYPE',
  RECORDING_TOO_LONG: 'RECORDING_TOO_LONG',
  UNSUPPORTED_RECORDING_URL: 'UNSUPPORTED_RECORDING_URL',
  RECORDING_UNAVAILABLE: 'RECORDING_UNAVAILABLE',
  UNSUPPORTED_ARTICLE_URL: 'UNSUPPORTED_ARTICLE_URL',
  ARTICLE_UNAVAILABLE: 'ARTICLE_UNAVAILABLE',
  ARTICLE_BLOCKED_BY_ROBOTS: 'ARTICLE_BLOCKED_BY_ROBOTS',
  ARTICLE_HAS_NO_TEXT: 'ARTICLE_HAS_NO_TEXT',
  CHAT_TURN_TOO_LARGE: 'CHAT_TURN_TOO_LARGE',
  ROUTE_NOT_FOUND: 'ROUTE_NOT_FOUND',
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODE)[keyof typeof ERROR_CODE];

export const REJECTION_REASON = {
  TOO_EASY: 'too_easy',
  TOO_HARD: 'too_hard',
  INCORRECT: 'incorrect',
  DUPLICATE: 'duplicate',
  OFF_TOPIC: 'off_topic',
  OTHER: 'other',
} as const;

export type RejectionReason = (typeof REJECTION_REASON)[keyof typeof REJECTION_REASON];

export const MEDIA_KIND = {
  IMAGE: 'image',
  AUDIO: 'audio',
} as const;

export type MediaKind = (typeof MEDIA_KIND)[keyof typeof MEDIA_KIND];

export const HEALTH_STATUS = {
  OK: 'ok',
  DEGRADED: 'degraded',
} as const;

export type HealthStatus = (typeof HEALTH_STATUS)[keyof typeof HEALTH_STATUS];
