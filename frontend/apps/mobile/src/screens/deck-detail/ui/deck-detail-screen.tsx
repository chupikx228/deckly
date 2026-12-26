import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, View } from 'react-native';

import { useDeckSummary } from '@/entities/deck';
import { NotePreview, useNotesInDeck } from '@/entities/note';
import { deleteDeck } from '@/features/edit-deck';
import { ROUTE_PARAM, routes } from '@/shared/config';
import type { NoteRow } from '@/shared/db';
import { useDayCutoff, useGoBack } from '@/shared/lib';
import { useDailyLimits } from '@/shared/model';
import { BackHeader, Button, EmptyState, IconButton, Screen, Text } from '@/shared/ui';

const keyExtractor = (note: NoteRow): string => note.id;

interface DeckHeadingProps {
  title: string;
  dueCards: number;
  totalCards: number;
  isEmpty: boolean;
  onAddNote: () => void;
  onStudy: () => void;
}

const DeckHeading = ({
  title,
  dueCards,
  totalCards,
  isEmpty,
  onAddNote,
  onStudy,
}: DeckHeadingProps) => {
  const { t } = useTranslation('deck');

  return (
    <>
      <View className="gap-1 pb-5 pt-1">
        <Text variant="display" numberOfLines={2}>
          {title}
        </Text>

        {isEmpty ? null : (
          <Text variant="caption" className={dueCards > 0 ? 'text-primary' : 'text-muted'}>
            {`${
              dueCards > 0 ? t('card.dueCount', { count: dueCards }) : t('card.noneDue')
            } · ${t('card.totalCount', { count: totalCards })}`}
          </Text>
        )}
      </View>

      {isEmpty ? null : (
        <View className="flex-row gap-3 pb-4">
          <View className="flex-1">
            <Button label={t('actions.addNote')} variant="secondary" onPress={onAddNote} />
          </View>
          <View className="flex-1">
            <Button label={t('actions.study')} disabled={dueCards === 0} onPress={onStudy} />
          </View>
        </View>
      )}
    </>
  );
};

export const DeckDetailScreen = () => {
  const { t } = useTranslation('deck');
  const { t: tCommon } = useTranslation('common');
  const router = useRouter();
  const cutoff = useDayCutoff();
  const limits = useDailyLimits();
  const params = useLocalSearchParams<{ deckId: string }>();
  const deckId = params[ROUTE_PARAM.DECK_ID];

  const { data: summaries, updatedAt } = useDeckSummary(deckId, cutoff, limits);
  const { data: notes } = useNotesInDeck(deckId);
  const summary = summaries[0];
  const dueCards = summary?.dueCards ?? 0;
  const isLoaded = updatedAt !== undefined;

  const openNote = useCallback(
    (noteId: string) => {
      router.push(routes.noteEditor(deckId, noteId));
    },
    [deckId, router],
  );

  const addNote = useCallback(() => {
    router.push(routes.newNote(deckId));
  }, [deckId, router]);

  const startStudy = useCallback(() => {
    router.push(routes.study(deckId));
  }, [deckId, router]);

  const goBack = useGoBack(routes.decks());

  const confirmDelete = useCallback(() => {
    Alert.alert(t('deleteConfirm.title'), t('deleteConfirm.description'), [
      { text: tCommon('actions.cancel'), style: 'cancel' },
      {
        text: tCommon('actions.delete'),
        style: 'destructive',
        onPress: () => {
          deleteDeck(deckId);
          goBack();
        },
      },
    ]);
  }, [deckId, goBack, t, tCommon]);

  const renderItem = useCallback(
    ({ item }: { item: NoteRow }) => (
      <NotePreview
        note={item}
        invalidLabel={t('note.invalid')}
        occlusionLabel={t('occlusion.label')}
        onPress={() => {
          openNote(item.id);
        }}
      />
    ),
    [openNote, t],
  );

  const isEmpty = notes.length === 0;

  if (!isLoaded) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator />
      </View>
    );
  }

  if (summary === undefined) {
    return (
      <Screen
        edges={['top', 'bottom']}
        header={<BackHeader onBack={goBack} accessibilityLabel={tCommon('actions.back')} />}
      >
        <EmptyState
          title={t('missing.title')}
          description={t('missing.description')}
          actionLabel={tCommon('actions.back')}
          onAction={goBack}
        />
      </Screen>
    );
  }

  return (
    <Screen
      headerFade
      edges={['top', 'bottom']}
      header={
        <>
          <BackHeader
            onBack={goBack}
            accessibilityLabel={tCommon('actions.back')}
            action={
              <IconButton
                name="trash-outline"
                tone="danger"
                accessibilityLabel={t('actions.deleteDeck')}
                onPress={confirmDelete}
              />
            }
          />
          <DeckHeading
            title={summary.title}
            dueCards={dueCards}
            totalCards={summary.totalCards}
            isEmpty={isEmpty}
            onAddNote={addNote}
            onStudy={startStudy}
          />
        </>
      }
      {...(isEmpty ? { footer: <Button label={t('actions.addNote')} onPress={addNote} /> } : {})}
      bleedTop
    >
      {(topInset) =>
        isEmpty ? (
          <View className="flex-1" style={{ paddingTop: topInset }}>
            <EmptyState title={t('empty.notesTitle')} description={t('empty.notesDescription')} />
          </View>
        ) : (
          <FlashList
            data={notes}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustContentInsets={false}
            maintainVisibleContentPosition={{ disabled: true }}
            contentContainerClassName="pb-section"
            contentContainerStyle={{ paddingTop: topInset }}
            ItemSeparatorComponent={() => <View className="h-3" />}
            showsVerticalScrollIndicator={false}
          />
        )
      }
    </Screen>
  );
};
