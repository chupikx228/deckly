import { ARTICLE_URL_MAX_LENGTH } from '@deckly/api-contract';

const ARTICLE_URL = /^https?:\/\/[^\s/?#@]+\.[^\s/?#@]+(?:[/?#]\S*)?$/i;

const YOUTUBE_HOST = /^https?:\/\/(?:(?:www\.|m\.|music\.)?youtube\.com|youtu\.be)(?:[/?#]|$)/i;

export const isLikelyArticleUrl = (value: string): boolean => {
  const trimmed = value.trim();

  return trimmed.length <= ARTICLE_URL_MAX_LENGTH && ARTICLE_URL.test(trimmed);
};

export const isRecordingUrl = (value: string): boolean => YOUTUBE_HOST.test(value.trim());
