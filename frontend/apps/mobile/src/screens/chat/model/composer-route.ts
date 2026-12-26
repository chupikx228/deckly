import type { SubmitRoute } from '@/features/generate-deck';
import { TOPIC_LENGTH } from '@/shared/config';
import { isLikelyArticleUrl, isRecordingUrl } from '@/shared/lib/url/article-url';

export const resolveComposerRoute = (text: string): SubmitRoute | null => {
  const trimmed = text.trim();

  if (isRecordingUrl(trimmed)) {
    return { kind: 'recordingUrl', url: trimmed };
  }

  if (isLikelyArticleUrl(trimmed)) {
    return { kind: 'article', url: trimmed };
  }

  if (trimmed.length < TOPIC_LENGTH.MIN || trimmed.length > TOPIC_LENGTH.MAX) {
    return null;
  }

  return { kind: 'topic', topic: trimmed };
};

export const canSubmitComposer = (text: string, hasThread: boolean): boolean => {
  const trimmed = text.trim();

  if (hasThread) {
    return trimmed.length >= TOPIC_LENGTH.MIN;
  }

  return resolveComposerRoute(trimmed) !== null;
};
