import { useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useChatThread } from '@/entities/chat';
import { updateChatThreadDraft } from '@/features/chat-thread';
import { LOCALE_LABEL, ROUTE_PARAM, SUPPORTED_LOCALES, routes } from '@/shared/config';
import { DECK_LANGUAGE_AUTO, toDeckLanguage, useGoBack, type DeckLanguage } from '@/shared/lib';
import { BackHeader, OptionList, Screen, Text, type OptionItem } from '@/shared/ui';

export const DeckLanguageScreen = () => {
  const { t } = useTranslation('chat');
  const { t: tCommon } = useTranslation('common');

  const params = useLocalSearchParams<{ threadId: string }>();
  const threadId = params[ROUTE_PARAM.THREAD_ID];
  const { data: threadRows } = useChatThread(threadId);
  const thread = threadRows[0];

  const goBack = useGoBack(routes.home());

  const options = useMemo<readonly OptionItem<DeckLanguage>[]>(
    () => [
      {
        value: DECK_LANGUAGE_AUTO,
        label: t('language.auto'),
        description: t('language.autoHint'),
      },
      ...SUPPORTED_LOCALES.map((locale) => ({
        value: locale,
        label: LOCALE_LABEL[locale],
      })),
    ],
    [t],
  );

  const handleChange = useCallback(
    (value: DeckLanguage) => {
      if (thread === undefined) {
        return;
      }

      updateChatThreadDraft(thread.id, { ...thread.draft, language: value });
      goBack();
    },
    [goBack, thread],
  );

  const current = toDeckLanguage(thread?.draft.language ?? DECK_LANGUAGE_AUTO);

  return (
    <Screen
      scrollable
      headerFade
      header={
        <BackHeader
          onBack={goBack}
          accessibilityLabel={tCommon('actions.back')}
          title={t('language.title')}
        />
      }
    >
      <Text variant="body" muted className="mx-4">
        {t('language.description')}
      </Text>

      <OptionList options={options} value={current} onChange={handleChange} />
    </Screen>
  );
};
