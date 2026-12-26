import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import {
  CARD_COUNT_OPTIONS,
  LOCALE_LABEL,
  NOTE_TYPE_LABEL_KEY,
  isSupportedLocale,
  type GeneratableType,
} from '@/shared/config';
import type { ChatThreadDraft } from '@/shared/db';
import { isAutoLanguage } from '@/shared/lib';
import { DisclosureRow, SegmentedControl, Text, type SegmentedOption } from '@/shared/ui';

export interface PlanCardProps {
  title: string;
  draft: ChatThreadDraft;
  onChangeCardCount: (cardCount: number) => void;
  onOpenTypes: () => void;
  onOpenLanguage: () => void;
}

const isGeneratableType = (value: string): value is GeneratableType => value in NOTE_TYPE_LABEL_KEY;

export const PlanCard = ({
  title,
  draft,
  onChangeCardCount,
  onOpenTypes,
  onOpenLanguage,
}: PlanCardProps) => {
  const { t } = useTranslation('chat');
  const { t: tGeneration } = useTranslation('generation');

  const countOptions = useMemo<readonly SegmentedOption<string>[]>(
    () => CARD_COUNT_OPTIONS.map((count) => ({ value: String(count), label: String(count) })),
    [],
  );

  const handleCountChange = useCallback(
    (value: string) => {
      const parsed = Number.parseInt(value, 10);

      if (Number.isNaN(parsed)) {
        return;
      }

      onChangeCardCount(parsed);
    },
    [onChangeCardCount],
  );

  const languageLabel = isAutoLanguage(draft.language)
    ? t('language.auto')
    : isSupportedLocale(draft.language)
      ? LOCALE_LABEL[draft.language]
      : draft.language;

  const typesLabel = draft.noteTypes
    .filter((type): type is GeneratableType => isGeneratableType(type))
    .map((type) => tGeneration(NOTE_TYPE_LABEL_KEY[type]))
    .join(', ');

  return (
    <View className="pt-4">
      <View
        pointerEvents="none"
        className="absolute left-7 right-7 top-0 h-10 rounded-card border border-border bg-surface opacity-70"
      />
      <View
        pointerEvents="none"
        className="absolute left-3 right-3 top-2 h-10 rounded-card border border-border bg-surface"
      />

      <View className="gap-4 rounded-card border border-border bg-surface p-4">
        <Text variant="heading" numberOfLines={2}>
          {title}
        </Text>

        <View className="gap-2">
          <Text variant="label" muted>
            {t('plan.cardCount')}
          </Text>
          <SegmentedControl
            options={countOptions}
            value={String(draft.cardCount)}
            onChange={handleCountChange}
          />
        </View>

        <View className="-mx-[16px] -my-2">
          <DisclosureRow label={t('plan.noteTypes')} value={typesLabel} onPress={onOpenTypes} />
          <DisclosureRow
            label={t('plan.language')}
            value={languageLabel}
            onPress={onOpenLanguage}
          />
        </View>
      </View>
    </View>
  );
};
