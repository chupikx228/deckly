import { CHAT_THREAD_STATUS, type ChatThreadStatus } from '@/shared/db';

export const CHAT_THREAD_STATUS_LABEL_KEY = {
  [CHAT_THREAD_STATUS.DRAFT]: 'status.draft',
  [CHAT_THREAD_STATUS.AWAITING_CONFIRMATION]: 'status.awaitingConfirmation',
  [CHAT_THREAD_STATUS.BUILDING]: 'status.building',
  [CHAT_THREAD_STATUS.AWAITING_REVIEW]: 'status.awaitingReview',
  [CHAT_THREAD_STATUS.STOPPED]: 'status.stopped',
  [CHAT_THREAD_STATUS.READY]: 'status.ready',
  [CHAT_THREAD_STATUS.FAILED]: 'status.failed',
} as const satisfies Record<ChatThreadStatus, string>;

const SETTLED_STATUSES: readonly ChatThreadStatus[] = [
  CHAT_THREAD_STATUS.STOPPED,
  CHAT_THREAD_STATUS.READY,
  CHAT_THREAD_STATUS.FAILED,
];

export const isThreadSettled = (status: ChatThreadStatus): boolean =>
  SETTLED_STATUSES.includes(status);

export const isThreadBuilding = (status: ChatThreadStatus): boolean =>
  status === CHAT_THREAD_STATUS.BUILDING;
