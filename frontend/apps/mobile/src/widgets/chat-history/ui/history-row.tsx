import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { CHAT_THREAD_STATUS_LABEL_KEY, type ChatThreadListItem } from '@/entities/chat';
import { useGenerationJob, toProgressPercent } from '@/entities/generation';
import { CHAT_THREAD_STATUS, type ChatThreadStatus } from '@/shared/db';
import { Icon, PressableScale, Text } from '@/shared/ui';

const ICON_NAME = {
  [CHAT_THREAD_STATUS.DRAFT]: 'ellipse-outline',
  [CHAT_THREAD_STATUS.AWAITING_CONFIRMATION]: 'chatbubble-outline',
  [CHAT_THREAD_STATUS.BUILDING]: 'ellipse',
  [CHAT_THREAD_STATUS.AWAITING_REVIEW]: 'eye-outline',
  [CHAT_THREAD_STATUS.STOPPED]: 'close',
  [CHAT_THREAD_STATUS.READY]: 'checkmark',
  [CHAT_THREAD_STATUS.FAILED]: 'alert',
} as const satisfies Record<ChatThreadStatus, string>;

const TILE_CLASS = {
  [CHAT_THREAD_STATUS.DRAFT]: 'bg-neutral',
  [CHAT_THREAD_STATUS.AWAITING_CONFIRMATION]: 'bg-primary-soft',
  [CHAT_THREAD_STATUS.BUILDING]: 'bg-accent-soft',
  [CHAT_THREAD_STATUS.AWAITING_REVIEW]: 'bg-primary-soft',
  [CHAT_THREAD_STATUS.STOPPED]: 'bg-neutral',
  [CHAT_THREAD_STATUS.READY]: 'bg-success-soft',
  [CHAT_THREAD_STATUS.FAILED]: 'bg-neutral',
} as const satisfies Record<ChatThreadStatus, string>;

const ICON_SIZE = {
  [CHAT_THREAD_STATUS.DRAFT]: 16,
  [CHAT_THREAD_STATUS.AWAITING_CONFIRMATION]: 18,
  [CHAT_THREAD_STATUS.BUILDING]: 10,
  [CHAT_THREAD_STATUS.AWAITING_REVIEW]: 18,
  [CHAT_THREAD_STATUS.STOPPED]: 16,
  [CHAT_THREAD_STATUS.READY]: 16,
  [CHAT_THREAD_STATUS.FAILED]: 16,
} as const satisfies Record<ChatThreadStatus, number>;

const ICON_CLASS = {
  [CHAT_THREAD_STATUS.DRAFT]: 'text-muted',
  [CHAT_THREAD_STATUS.AWAITING_CONFIRMATION]: 'text-primary',
  [CHAT_THREAD_STATUS.BUILDING]: 'text-accent',
  [CHAT_THREAD_STATUS.AWAITING_REVIEW]: 'text-primary',
  [CHAT_THREAD_STATUS.STOPPED]: 'text-muted',
  [CHAT_THREAD_STATUS.READY]: 'text-success',
  [CHAT_THREAD_STATUS.FAILED]: 'text-danger',
} as const satisfies Record<ChatThreadStatus, string>;

export interface HistoryRowProps {
  thread: ChatThreadListItem;
  isCurrent: boolean;
  onPress: (threadId: string) => void;
}

export const HistoryRow = ({ thread, isCurrent, onPress }: HistoryRowProps) => {
  const { t } = useTranslation('chat');
  const isBuilding = thread.status === CHAT_THREAD_STATUS.BUILDING && thread.jobId !== null;
  const { data: job } = useGenerationJob(thread.jobId ?? '', isBuilding);
  const buildPercent = isBuilding && job !== undefined ? toProgressPercent(job.progress) : null;

  const status =
    thread.status === CHAT_THREAD_STATUS.READY
      ? t('status.ready', { count: thread.deckCards })
      : buildPercent === null
        ? t(CHAT_THREAD_STATUS_LABEL_KEY[thread.status])
        : t('status.buildingProgress', { percent: buildPercent });

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={thread.title}
      accessibilityState={{ selected: isCurrent }}
      onPress={() => {
        onPress(thread.id);
      }}
      className={[
        'min-h-[60px] flex-row items-center gap-[12px] rounded-[16px] px-[10px]',
        isCurrent ? 'bg-primary-soft' : '',
      ].join(' ')}
    >
      <View
        className={[
          'h-9 w-9 items-center justify-center rounded-xl',
          TILE_CLASS[thread.status],
        ].join(' ')}
      >
        <Icon
          name={ICON_NAME[thread.status]}
          size={ICON_SIZE[thread.status]}
          className={ICON_CLASS[thread.status]}
        />
      </View>

      <View className="min-w-0 flex-1">
        <Text variant="subtitle" numberOfLines={1}>
          {thread.title}
        </Text>
        <Text
          variant="footnote"
          muted={!isCurrent}
          numberOfLines={1}
          className={isCurrent ? '!text-primary' : ''}
        >
          {status}
        </Text>
      </View>
    </PressableScale>
  );
};
