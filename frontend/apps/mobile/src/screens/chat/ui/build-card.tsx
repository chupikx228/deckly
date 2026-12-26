import { JOB_STAGE_ORDER, type GenerationJob, type JobStage } from '@deckly/api-contract';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { STAGE_LABEL_KEY, toProgressPercent } from '@/entities/generation';
import { Icon, PressableScale, Text } from '@/shared/ui';

const stageIndex = (stage: JobStage | null): number =>
  stage === null ? -1 : JOB_STAGE_ORDER.indexOf(stage);

interface StageRowProps {
  stage: JobStage;
  state: 'done' | 'active' | 'idle';
}

const StageRow = ({ stage, state }: StageRowProps) => {
  const { t } = useTranslation('generation');

  return (
    <View className="flex-row items-center gap-2.5">
      {state === 'done' ? (
        <Icon name="checkmark" size={20} className="text-success" />
      ) : (
        <Icon
          name={state === 'active' ? 'ellipsis-horizontal-circle-outline' : 'ellipse-outline'}
          size={20}
          className={state === 'active' ? 'text-primary' : 'text-muted'}
        />
      )}

      <Text
        variant="subheadline"
        muted={state !== 'active'}
        className={state === 'active' ? 'font-semibold' : ''}
      >
        {t(STAGE_LABEL_KEY[stage])}
      </Text>
    </View>
  );
};

export interface BuildCardProps {
  job: GenerationJob;
  onStop: () => void;
}

export const BuildCard = ({ job, onStop }: BuildCardProps) => {
  const { t } = useTranslation('chat');
  const percent = toProgressPercent(job.progress);
  const current = stageIndex(job.stage);

  return (
    <View className="gap-4 rounded-card border border-border bg-surface p-4">
      <View className="gap-2.5">
        <View className="flex-row items-baseline justify-between">
          <Text variant="headline">{t('build.title')}</Text>
          <Text variant="subheadline" muted>
            {t('build.progress', { percent })}
          </Text>
        </View>

        <View className="h-1.5 overflow-hidden rounded-full bg-neutral">
          <View className="h-1.5 rounded-full bg-primary" style={{ width: `${percent}%` }} />
        </View>
      </View>

      <View className="gap-1">
        {JOB_STAGE_ORDER.map((stage, index) => (
          <StageRow
            key={stage}
            stage={stage}
            state={index < current ? 'done' : index === current ? 'active' : 'idle'}
          />
        ))}
      </View>

      <View className="flex-row items-start gap-2.5">
        <Icon name="notifications-outline" size={20} className="mt-0.5 text-muted" />
        <Text variant="label" muted className="flex-1">
          {t('build.backgroundNotice')}
        </Text>
      </View>

      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t('build.stop')}
        onPress={onStop}
        className="h-11 justify-center"
      >
        <Text variant="subtitle" className="!text-danger">
          {t('build.stop')}
        </Text>
      </PressableScale>
    </View>
  );
};
