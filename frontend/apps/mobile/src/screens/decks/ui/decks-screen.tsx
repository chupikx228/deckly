import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { useChatThreadList } from '@/entities/chat';
import { type DeckSummary, useDeckSummaries } from '@/entities/deck';
import { useFirstNoteByDeck } from '@/entities/note';
import { useDeckSearchStore } from '@/features/deck-search';
import { MOTION, routes } from '@/shared/config';
import { useDayCutoff } from '@/shared/lib';
import { useDailyLimits } from '@/shared/model';
import { EmptyState, Screen } from '@/shared/ui';

import { previewByDeck } from '../model/deck-preview';
import { filterDecks } from '../model/filter-decks';
import { threadByDeck } from '../model/thread-by-deck';

import { CreateDeckRow } from './create-deck-row';
import { DeckComposer, EMPTY_DECK_DRAFT } from './deck-composer';
import { DeckListItem } from './deck-list-item';
import { DeckSearchDock } from './deck-search-dock';
import { DecksHeader } from './decks-header';

const keyExtractor = (deck: DeckSummary): string => deck.id;

const Separator = () => <View className="h-3.5" />;

const SETTLE_WINDOW_MS =
  MOTION.DECK_SETTLE.STAGGER_LIMIT * MOTION.DECK_SETTLE.CARD_STAGGER_MS +
  3 * MOTION.DECK_SETTLE.EDGE_STAGGER_MS +
  600;

export const DecksScreen = () => {
  const { t } = useTranslation('deck');
  const router = useRouter();
  const listRef = useRef<FlashListRef<DeckSummary>>(null);
  const [isComposing, setIsComposing] = useState(false);
  const [isSettling, setIsSettling] = useState(true);
  const [draft, setDraft] = useState(EMPTY_DECK_DRAFT);
  const isSearching = useDeckSearchStore((state) => state.isOpen);
  const query = useDeckSearchStore((state) => state.query);
  const setQuery = useDeckSearchStore((state) => state.setQuery);
  const openSearch = useDeckSearchStore((state) => state.openSearch);
  const closeSearch = useDeckSearchStore((state) => state.closeSearch);
  const cutoff = useDayCutoff();
  const limits = useDailyLimits();
  const { data } = useDeckSummaries(cutoff, limits);
  const { data: threads } = useChatThreadList();
  const { data: firstNotes } = useFirstNoteByDeck();

  const chatByDeck = useMemo(() => threadByDeck(threads), [threads]);
  const previews = useMemo(() => previewByDeck(firstNotes), [firstNotes]);
  const visibleDecks = useMemo(() => filterDecks(data, query), [data, query]);

  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [query]);

  useFocusEffect(
    useCallback(() => {
      setIsSettling(true);

      const timer = setTimeout(() => {
        setIsSettling(false);
      }, SETTLE_WINDOW_MS);

      return () => {
        clearTimeout(timer);
      };
    }, []),
  );

  useEffect(
    () => () => {
      closeSearch();
    },
    [closeSearch],
  );

  const openDeck = useCallback(
    (deckId: string) => {
      router.push(routes.deckDetail(deckId));
    },
    [router],
  );

  const openChat = useCallback(
    (threadId: string) => {
      router.push(routes.createWithThread(threadId));
    },
    [router],
  );

  const handleCreated = useCallback(
    (deckId: string) => {
      setIsComposing(false);
      setDraft(EMPTY_DECK_DRAFT);
      openDeck(deckId);
    },
    [openDeck],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: DeckSummary; index: number }) => (
      <DeckListItem
        deck={item}
        onPress={openDeck}
        preview={previews.get(item.id) ?? null}
        threadId={chatByDeck.get(item.id) ?? null}
        onOpenChat={openChat}
        appearIndex={isSettling ? index : undefined}
      />
    ),
    [chatByDeck, isSettling, openChat, openDeck, previews],
  );

  const stopSearch = useCallback(() => {
    Keyboard.dismiss();
    closeSearch();
  }, [closeSearch]);

  const stopComposing = useCallback(() => {
    setIsComposing(false);
    setDraft(EMPTY_DECK_DRAFT);
  }, []);

  const startComposing = useCallback(() => {
    setIsComposing(true);
    listRef.current?.scrollToEnd({ animated: true });
  }, []);

  const creator = isSearching ? null : (
    <Animated.View
      entering={FadeIn.duration(MOTION.SEARCH_FADE_MS).reduceMotion(ReduceMotion.System)}
      exiting={FadeOut.duration(MOTION.SEARCH_FADE_MS).reduceMotion(ReduceMotion.System)}
    >
      {isComposing ? (
        <DeckComposer
          draft={draft}
          onChange={setDraft}
          onCreated={handleCreated}
          onCancel={stopComposing}
        />
      ) : (
        <CreateDeckRow label={t('actions.createDeckManual')} onPress={startComposing} />
      )}
    </Animated.View>
  );

  return (
    <View className="flex-1">
      <Screen
        underTabBar
        headerFade
        bleedTop
        header={
          <View className="pb-4">
            <DecksHeader isSearching={isSearching} onOpenSearch={openSearch} />
          </View>
        }
      >
        {(topInset) => (
          <>
            {data.length === 0 ? (
              <View className="flex-1 gap-4" style={{ paddingTop: topInset }}>
                <EmptyState title={t('empty.title')} description={t('empty.description')} />
                {creator}
              </View>
            ) : null}

            {data.length > 0 && visibleDecks.length === 0 ? (
              <View className="flex-1" style={{ paddingTop: topInset }}>
                <EmptyState
                  title={t('list.nothingFound')}
                  description={t('list.nothingFoundDescription')}
                />
              </View>
            ) : null}

            {visibleDecks.length > 0 ? (
              <FlashList
                ref={listRef}
                data={visibleDecks}
                renderItem={renderItem}
                keyExtractor={keyExtractor}
                contentInsetAdjustmentBehavior="never"
                automaticallyAdjustContentInsets={false}
                contentContainerClassName="pb-section"
                contentContainerStyle={{ paddingTop: topInset }}
                ItemSeparatorComponent={Separator}
                ListFooterComponent={<View className="pt-3.5">{creator}</View>}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              />
            ) : null}
          </>
        )}
      </Screen>

      <DeckSearchDock
        isOpen={isSearching}
        query={query}
        onChangeQuery={setQuery}
        onClose={stopSearch}
      />
    </View>
  );
};
