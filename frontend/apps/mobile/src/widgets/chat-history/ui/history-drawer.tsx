import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInLeft, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { groupChatThreads, useChatThreadList } from '@/entities/chat';
import { useThreadSelection } from '@/features/chat-thread';
import { MOTION } from '@/shared/config';
import { GLYPH, ICON_BUTTON_DIAMETER, IconButton, SearchField, Text } from '@/shared/ui';

import { HISTORY_PANEL_WIDTH } from '../config/layout';
import { HistoryRow } from './history-row';

const PANEL_PADDING_LEFT = 16;
const PANEL_PADDING_RIGHT = 12;
const PANEL_PADDING_BOTTOM = 24;
const PANEL_GAP = 16;

const rowEntering = (position: number) =>
  FadeInLeft.delay(
    Math.min(position, MOTION.DRAWER_ROW_STAGGER_LIMIT) * MOTION.DRAWER_ROW_STAGGER_MS,
  )
    .duration(MOTION.DRAWER_ROW_MS)
    .reduceMotion(ReduceMotion.System);

export const HistoryDrawer = () => {
  const { t } = useTranslation('chat');
  const [query, setQuery] = useState('');
  const { data: threads } = useChatThreadList();
  const { threadId, selectThread, startNewChat } = useThreadSelection();
  const insets = useSafeAreaInsets();

  const sections = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const matching =
      needle.length === 0
        ? threads
        : threads.filter((thread) => thread.title.toLocaleLowerCase().includes(needle));

    let position = 0;

    return groupChatThreads(matching, threadId, Date.now()).map((section) => {
      const firstPosition = position;
      position += section.threads.length;

      return { ...section, firstPosition };
    });
  }, [query, threadId, threads]);

  return (
    <View
      className="absolute bottom-0 left-0 top-0 bg-surface"
      style={{
        width: HISTORY_PANEL_WIDTH,
        paddingTop: insets.top,
        paddingBottom: insets.bottom + PANEL_PADDING_BOTTOM,
        paddingLeft: PANEL_PADDING_LEFT,
        paddingRight: PANEL_PADDING_RIGHT,
        gap: PANEL_GAP,
      }}
    >
      <View
        className="flex-row items-center justify-between pl-1 pt-2"
        style={{ minHeight: ICON_BUTTON_DIAMETER }}
      >
        <Text variant="metric">{t('history.title')}</Text>
        <IconButton
          glyph={GLYPH.NEW_CHAT}
          surface="neutral"
          accessibilityLabel={t('history.newChat')}
          onPress={startNewChat}
        />
      </View>

      <SearchField value={query} onChangeText={setQuery} placeholder={t('history.search')} />

      {sections.length === 0 ? (
        <Text muted className="px-2">
          {t('history.empty')}
        </Text>
      ) : (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ gap: PANEL_GAP }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {sections.map((section) => (
            <View key={section.id} className="gap-1">
              <Text variant="footnote" muted className="px-2">
                {t(`history.section.${section.id}`)}
              </Text>
              {section.threads.map((thread, index) => (
                <Animated.View
                  key={thread.id}
                  entering={rowEntering(section.firstPosition + index)}
                >
                  <HistoryRow
                    thread={thread}
                    isCurrent={thread.id === threadId}
                    onPress={selectThread}
                  />
                </Animated.View>
              ))}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
};
