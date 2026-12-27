import { ERROR_CODE, type ErrorCode } from '@deckly/api-contract';

import { ApiError } from '../errors';

const problem = (
  title: string,
  status: number,
  code: ErrorCode,
  retryAfterSeconds?: number,
): ApiError => new ApiError({ type: 'about:blank', title, status, code, retryAfterSeconds });

export const notFound = (): ApiError => problem('Job not found', 404, ERROR_CODE.JOB_NOT_FOUND);

export const documentTooLarge = (): ApiError =>
  problem('Document too large', 413, ERROR_CODE.DOCUMENT_TOO_LARGE);

export const unsupportedArticleUrl = (): ApiError =>
  problem('Unsupported article URL', 422, ERROR_CODE.UNSUPPORTED_ARTICLE_URL);

export const unsupportedDocumentType = (): ApiError =>
  problem('Unsupported document type', 415, ERROR_CODE.UNSUPPORTED_DOCUMENT_TYPE);

export const unsupportedRecordingUrl = (): ApiError =>
  problem('Unsupported recording URL', 422, ERROR_CODE.UNSUPPORTED_RECORDING_URL);

export const recordingTooLong = (): ApiError =>
  problem('Recording too long', 422, ERROR_CODE.RECORDING_TOO_LONG);

export const recordingUnavailable = (): ApiError =>
  problem('Recording unavailable', 422, ERROR_CODE.RECORDING_UNAVAILABLE);

export const validationFailed = (title: string): ApiError =>
  problem(title, 400, ERROR_CODE.VALIDATION_FAILED);

export const documentRegenerationUnsupported = (): ApiError =>
  problem(
    'A document-sourced note cannot be regenerated',
    422,
    ERROR_CODE.DOCUMENT_REGENERATION_UNSUPPORTED,
  );

export const chatTurnTooLarge = (): ApiError =>
  problem('Chat turn too large', 413, ERROR_CODE.CHAT_TURN_TOO_LARGE);

export const chatRejected = (): ApiError =>
  problem('Topic rejected', 422, ERROR_CODE.TOPIC_REJECTED);

export const chatRateLimited = (retryAfterSeconds: number): ApiError =>
  problem('Rate limited', 429, ERROR_CODE.RATE_LIMITED, retryAfterSeconds);

export const chatUnavailable = (retryAfterSeconds: number): ApiError =>
  problem('Upstream unavailable', 503, ERROR_CODE.UPSTREAM_UNAVAILABLE, retryAfterSeconds);
