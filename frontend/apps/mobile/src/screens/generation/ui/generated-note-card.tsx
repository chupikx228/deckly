import type { GeneratedNote, RejectionReason } from '@deckly/api-contract';
import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { NoteImage, pickGeneratedImage, pickGeneratedImageById } from '@/entities/media';
import {
  CARD_FACE_KIND,
  FORWARD_ORDINAL,
  deriveCardOrdinals,
  getCardFaces,
  safeParseTypedNote,
  type ImageOcclusionRegion,
} from '@/entities/note';
import { NOTE_TYPE } from '@/shared/config';
import { Button, Card, Text } from '@/shared/ui';
import { OcclusionEditor } from '@/widgets/occlusion';

import { ReasonPicker } from './reason-picker';
import { SourceCitation } from './source-citation';

export interface GeneratedNoteCardProps {
  note: GeneratedNote;
  isRegenerating: boolean;
  onRegenerate: (clientId: string, reason: RejectionReason) => void;
  onDiscard: (clientId: string) => void;
  onEditRegions: (clientId: string, regions: readonly ImageOcclusionRegion[]) => void;
}

export const GeneratedNoteCard = memo(
  ({ note, isRegenerating, onRegenerate, onDiscard, onEditRegions }: GeneratedNoteCardProps) => {
    const { t } = useTranslation('generation');
    const { t: tDeck } = useTranslation('deck');

    const [isPickingReason, setIsPickingReason] = useState(false);

    const typed = safeParseTypedNote(note.noteType, note.fields);

    const handleAskReason = useCallback(() => {
      setIsPickingReason(true);
    }, []);

    const handleCancelReason = useCallback(() => {
      setIsPickingReason(false);
    }, []);

    const handlePickReason = useCallback(
      (reason: RejectionReason) => {
        setIsPickingReason(false);
        onRegenerate(note.clientId, reason);
      },
      [note.clientId, onRegenerate],
    );

    const handleDiscard = useCallback(() => {
      onDiscard(note.clientId);
    }, [note.clientId, onDiscard]);

    const handleEditRegions = useCallback(
      (regions: readonly ImageOcclusionRegion[]) => {
        onEditRegions(note.clientId, regions);
      },
      [note.clientId, onEditRegions],
    );

    if (typed === null) {
      return (
        <Card>
          <Text variant="body" className="text-danger">
            {tDeck('note.invalid')}
          </Text>
        </Card>
      );
    }

    const [firstOrdinal] = deriveCardOrdinals(typed);
    const [firstSource] = note.sources;
    const faces = getCardFaces(typed, firstOrdinal ?? FORWARD_ORDINAL);

    if (typed.noteType === NOTE_TYPE.IMAGE_OCCLUSION) {
      const occlusionImage = pickGeneratedImageById(note.media, typed.fields.imageId);

      return (
        <Card>
          <View className="gap-3">
            {occlusionImage === null ? (
              <Text variant="body" className="text-danger">
                {tDeck('occlusion.unavailable')}
              </Text>
            ) : (
              <OcclusionEditor
                media={occlusionImage}
                regions={typed.fields.regions}
                onChange={handleEditRegions}
              />
            )}

            <SourceCitation source={firstSource} />

            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button
                  label={t('preview.discard')}
                  variant="ghost"
                  size="small"
                  onPress={handleDiscard}
                />
              </View>
            </View>
          </View>
        </Card>
      );
    }

    const image = pickGeneratedImage(note.media);

    return (
      <Card>
        <View className="gap-3">
          {image === null ? null : <NoteImage media={image} />}

          <View className="gap-1">
            <Text variant="label">{faces.kind === CARD_FACE_KIND.TEXT ? faces.question : ''}</Text>
            <Text variant="body" muted>
              {faces.kind === CARD_FACE_KIND.TEXT ? faces.answer : ''}
            </Text>
          </View>

          <SourceCitation source={firstSource} />

          {isPickingReason ? (
            <ReasonPicker onPick={handlePickReason} onCancel={handleCancelReason} />
          ) : (
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button
                  label={t('preview.regenerate')}
                  variant="secondary"
                  size="small"
                  isLoading={isRegenerating}
                  onPress={handleAskReason}
                />
              </View>
              <View className="flex-1">
                <Button
                  label={t('preview.discard')}
                  variant="ghost"
                  size="small"
                  onPress={handleDiscard}
                />
              </View>
            </View>
          )}
        </View>
      </Card>
    );
  },
);

GeneratedNoteCard.displayName = 'GeneratedNoteCard';
