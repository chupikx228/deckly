import { useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useChatThread } from '@/entities/chat';
import { useServiceHealth } from '@/entities/generation';
import { updateChatThreadDraft } from '@/features/chat-thread';
import {
  NOTE_TYPE,
  NOTE_TYPE_HINT_KEY,
  NOTE_TYPE_LABEL_KEY,
  ROUTE_PARAM,
  routes,
  SCREEN_TOP_GAP,
  type NoteType,
} from '@/shared/config';
import { useGoBack } from '@/shared/lib';
import { BackHeader, Screen, Text, ToggleList, type OptionItem } from '@/shared/ui';

import { toggleNoteType, toOfferedTypes } from '../model/note-type-selection';

export const NoteTypesScreen = () => {
  const { t } = useTranslation('chat');
  const { t: tCommon } = useTranslation('common');
  const { t: tDeck } = useTranslation('deck');
  const { t: tGeneration } = useTranslation('generation');

  const params = useLocalSearchParams<{ threadId: string }>();
  const threadId = params[ROUTE_PARAM.THREAD_ID];
  const { data: threadRows } = useChatThread(threadId);
  const thread = threadRows[0];
  const { data: health } = useServiceHealth();
  const offered = useMemo(() => toOfferedTypes(health?.capabilities?.noteTypes), [health]);

  const goBack = useGoBack(routes.home());

  const options = useMemo<readonly OptionItem<NoteType>[]>(
    () =>
      offered.map((type) => ({
        value: type,
        label: tGeneration(NOTE_TYPE_LABEL_KEY[type]),
        description: tDeck(NOTE_TYPE_HINT_KEY[type]),
      })),
    [offered, tDeck, tGeneration],
  );

  const handleToggle = useCallback(
    (value: NoteType) => {
      if (thread === undefined) {
        return;
      }

      const noteTypes = toggleNoteType(thread.draft.noteTypes, value);

      updateChatThreadDraft(thread.id, {
        ...thread.draft,
        noteTypes,
        includeImages: noteTypes.includes(NOTE_TYPE.IMAGE_OCCLUSION) || thread.draft.includeImages,
      });
    },
    [thread],
  );

  return (
    <Screen
      scrollable
      headerFade
      className="gap-5"
      topGap={SCREEN_TOP_GAP.NOTE_TYPES}
      header={
        <BackHeader
          onBack={goBack}
          accessibilityLabel={tCommon('actions.back')}
          title={t('noteTypes.title')}
        />
      }
    >
      <Text variant="body" muted className="mx-4">
        {t('noteTypes.description')}
      </Text>

      <ToggleList
        options={options}
        values={thread?.draft.noteTypes ?? []}
        onToggle={handleToggle}
      />

      <View className="gap-2">
        <Text variant="body" muted className="mx-4">
          {t('noteTypes.previewLabel')}
        </Text>

        <View className="gap-2.5 rounded-card bg-primary-soft p-4">
          <Text variant="subtitle">{t('noteTypes.previewQuestion')}</Text>
          <View className="h-px bg-border" />
          <Text variant="label" className="text-primary">
            {t('noteTypes.previewAnswer')}
          </Text>
        </View>
      </View>
    </Screen>
  );
};
