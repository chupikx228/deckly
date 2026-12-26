import type { GenerationJob } from '@deckly/api-contract';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { CHAT_THREAD_STATUS, type ChatThreadStatus } from '@/shared/db';
import { routes } from '@/shared/config';
import { Button, Icon, Text } from '@/shared/ui';

import { BuildCard } from './build-card';

interface OutcomeCardProps {
  icon: 'checkmark-circle' | 'close-circle' | 'alert-circle';
  tone: 'success' | 'danger' | 'muted';
  title: string;
  action?: { label: string; onPress: () => void };
}

const TONE_CLASS = {
  success: 'text-success',
  danger: 'text-danger',
  muted: 'text-muted',
} as const;

const OutcomeCard = ({ icon, tone, title, action }: OutcomeCardProps) => (
  <View className="gap-3 rounded-card border border-border bg-surface p-4">
    <View className="flex-row items-center gap-2.5">
      <Icon name={icon} size={22} className={TONE_CLASS[tone]} />
      <Text variant="subtitle" className="flex-1">
        {title}
      </Text>
    </View>

    {action === undefined ? null : (
      <Button label={action.label} onPress={action.onPress} size="medium" />
    )}
  </View>
);

export interface JobSectionProps {
  status: ChatThreadStatus;
  jobId: string;
  deckId: string | null;
  job: GenerationJob | undefined;
  onStop: () => void;
  onRetry: () => void;
}

export const JobSection = ({ status, jobId, deckId, job, onStop, onRetry }: JobSectionProps) => {
  const { t } = useTranslation('chat');
  const router = useRouter();

  const openReview = useCallback(() => {
    router.push(routes.generation(jobId));
  }, [jobId, router]);

  const openDeck = useCallback(() => {
    if (deckId !== null) {
      router.push(routes.deckDetail(deckId));
    }
  }, [deckId, router]);

  if (status === CHAT_THREAD_STATUS.BUILDING) {
    return job === undefined ? null : <BuildCard job={job} onStop={onStop} />;
  }

  if (status === CHAT_THREAD_STATUS.AWAITING_REVIEW) {
    return (
      <OutcomeCard
        icon="checkmark-circle"
        tone="success"
        title={t('build.readyTitle')}
        action={{ label: t('build.review'), onPress: openReview }}
      />
    );
  }

  if (status === CHAT_THREAD_STATUS.READY && deckId !== null) {
    return (
      <OutcomeCard
        icon="checkmark-circle"
        tone="success"
        title={t('build.savedTitle')}
        action={{ label: t('build.openDeck'), onPress: openDeck }}
      />
    );
  }

  if (status === CHAT_THREAD_STATUS.STOPPED) {
    return (
      <OutcomeCard
        icon="close-circle"
        tone="muted"
        title={t('build.stopped')}
        action={{ label: t('build.retry'), onPress: onRetry }}
      />
    );
  }

  if (status === CHAT_THREAD_STATUS.FAILED) {
    return (
      <OutcomeCard
        icon="alert-circle"
        tone="danger"
        title={t('build.failed')}
        action={{ label: t('build.retry'), onPress: onRetry }}
      />
    );
  }

  return null;
};
