import type { GeneratedDeck, GeneratedNote, RejectionReason } from '@deckly/api-contract';
import { FlashList } from '@shopify/flash-list';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { countNoteCards, type ImageOcclusionRegion } from '@/entities/note';
import {
  downloadDeckMedia,
  importGeneratedDeck,
  useRegenerateNote,
} from '@/features/generate-deck';
import type { Locale } from '@/shared/config';
import { BackHeader, Button, EmptyState, Screen, Text } from '@/shared/ui';

import { GeneratedNoteCard } from './generated-note-card';

export interface GenerationPreviewProps {
  jobId: string;
  deck: GeneratedDeck;
  initialNotes: readonly GeneratedNote[];
  topic: string;
  language: Locale;
  onSaved: (deckId: string) => void;
  onDiscardAll: () => void;
}

const keyExtractor = (note: GeneratedNote): string => note.clientId;

export const GenerationPreview = ({
  jobId,
  deck,
  initialNotes,
  topic,
  language,
  onSaved,
  onDiscardAll,
}: GenerationPreviewProps) => {
  const { t } = useTranslation('generation');
  const { t: tCommon } = useTranslation('common');
  const [notes, setNotes] = useState<readonly GeneratedNote[]>(initialNotes);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);

  const regenerate = useRegenerateNote();

  const unreadableCount = useMemo(
    () => notes.filter((note) => countNoteCards(note.noteType, note.fields) === 0).length,
    [notes],
  );

  const handleDiscard = useCallback((clientId: string) => {
    if (isSavingRef.current) {
      return;
    }

    setNotes((current) => current.filter((note) => note.clientId !== clientId));
  }, []);

  const handleRegenerate = useCallback(
    (clientId: string, reason: RejectionReason) => {
      if (regeneratingId !== null || isSavingRef.current) {
        return;
      }

      const target = notes.find((note) => note.clientId === clientId);

      if (target === undefined) {
        return;
      }

      setRegeneratingId(clientId);

      regenerate.mutate(
        {
          topic,
          language,
          noteType: target.noteType,
          rejectedNote: { fields: target.fields },
          reason,
        },
        {
          onSuccess: (replacement) => {
            setNotes((current) =>
              current.map((note) =>
                note.clientId === clientId ? { ...replacement, clientId } : note,
              ),
            );
          },
          onSettled: () => {
            setRegeneratingId(null);
          },
        },
      );
    },
    [language, notes, regenerate, regeneratingId, topic],
  );

  const handleEditRegions = useCallback(
    (clientId: string, regions: readonly ImageOcclusionRegion[]) => {
      if (isSavingRef.current) {
        return;
      }

      setNotes((current) =>
        current.map((note) =>
          note.clientId === clientId
            ? { ...note, fields: { ...note.fields, regions: [...regions] } }
            : note,
        ),
      );
    },
    [],
  );

  const handleSave = useCallback(async () => {
    if (isSavingRef.current) {
      return;
    }

    isSavingRef.current = true;
    setIsSaving(true);

    const result = importGeneratedDeck({ deck, notes, jobId });

    await downloadDeckMedia(result.pendingMedia);

    onSaved(result.deckId);
  }, [deck, jobId, notes, onSaved]);

  const handleDiscardAll = useCallback(() => {
    if (!isSavingRef.current) {
      onDiscardAll();
    }
  }, [onDiscardAll]);

  const renderItem = useCallback(
    ({ item }: { item: GeneratedNote }) => (
      <GeneratedNoteCard
        note={item}
        isRegenerating={regeneratingId === item.clientId}
        onRegenerate={handleRegenerate}
        onDiscard={handleDiscard}
        onEditRegions={handleEditRegions}
      />
    ),
    [handleDiscard, handleEditRegions, handleRegenerate, regeneratingId],
  );

  if (notes.length === 0) {
    return (
      <Screen>
        <EmptyState
          title={t('preview.title')}
          description={t('preview.empty')}
          actionLabel={t('preview.discard')}
          onAction={onDiscardAll}
        />
      </Screen>
    );
  }

  return (
    <Screen
      bleedTop
      headerFade
      header={
        <>
          <BackHeader onBack={handleDiscardAll} accessibilityLabel={tCommon('actions.close')} />

          <View className="gap-1 py-3">
            <Text variant="title">{t('preview.title')}</Text>
            <Text variant="caption">{t('preview.noteCount', { count: notes.length })}</Text>

            {unreadableCount === 0 ? null : (
              <Text variant="caption" className="text-warning">
                {t('preview.skipped', { count: unreadableCount })}
              </Text>
            )}
          </View>
        </>
      }
    >
      {(topInset) => (
        <>
          <FlashList
            data={notes}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustContentInsets={false}
            contentContainerStyle={{ paddingTop: topInset }}
            ItemSeparatorComponent={() => <View className="h-3" />}
            showsVerticalScrollIndicator={false}
          />

          <View className="gap-2 py-4">
            <Button label={t('preview.save')} isLoading={isSaving} onPress={handleSave} />
            <Button
              label={t('preview.discard')}
              variant="ghost"
              disabled={isSaving}
              onPress={handleDiscardAll}
            />
          </View>
        </>
      )}
    </Screen>
  );
};
