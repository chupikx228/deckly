import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { createDeck } from '@/features/edit-deck';
import { Button, Card, TextField } from '@/shared/ui';

export interface DeckDraft {
  readonly title: string;
  readonly description: string;
}

export const EMPTY_DECK_DRAFT: DeckDraft = { title: '', description: '' };

export interface DeckComposerProps {
  draft: DeckDraft;
  onChange: (draft: DeckDraft) => void;
  onCreated: (deckId: string) => void;
  onCancel: () => void;
}

export const DeckComposer = ({ draft, onChange, onCreated, onCancel }: DeckComposerProps) => {
  const { t } = useTranslation('deck');
  const { t: tCommon } = useTranslation('common');

  const canSubmit = draft.title.trim().length > 0;

  const setTitle = useCallback(
    (title: string) => {
      onChange({ ...draft, title });
    },
    [draft, onChange],
  );

  const setDescription = useCallback(
    (description: string) => {
      onChange({ ...draft, description });
    },
    [draft, onChange],
  );

  const handleCreate = useCallback(() => {
    if (!canSubmit) {
      return;
    }

    onCreated(createDeck({ title: draft.title, description: draft.description.trim() || null }));
  }, [canSubmit, draft, onCreated]);

  return (
    <Card>
      <View className="gap-3">
        <TextField
          label={t('form.titleLabel')}
          placeholder={t('form.titlePlaceholder')}
          value={draft.title}
          autoFocus
          onChangeText={setTitle}
        />

        <TextField
          label={t('form.descriptionLabel')}
          placeholder={t('form.descriptionPlaceholder')}
          value={draft.description}
          onChangeText={setDescription}
        />

        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button label={tCommon('actions.cancel')} variant="ghost" onPress={onCancel} />
          </View>
          <View className="flex-1">
            <Button label={t('form.create')} disabled={!canSubmit} onPress={handleCreate} />
          </View>
        </View>
      </View>
    </Card>
  );
};
