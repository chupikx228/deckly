import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, View } from 'react-native';

import { useNote } from '@/entities/note';
import { deleteNote, saveNote } from '@/features/edit-note';
import { NEW_NOTE_ID, ROUTE_PARAM, routes } from '@/shared/config';
import { useGoBack } from '@/shared/lib';

import {
  EMPTY_NOTE_FORM_VALUES,
  toNoteFormValues,
  type EditableNoteType,
} from '../model/note-form-values';
import { NoteForm } from './note-form';

export const NoteEditorScreen = () => {
  const { t: tCommon } = useTranslation('common');
  const params = useLocalSearchParams<{ deckId: string; noteId: string }>();
  const deckId = params[ROUTE_PARAM.DECK_ID];
  const routeNoteId = params[ROUTE_PARAM.NOTE_ID];
  const isNew = routeNoteId === NEW_NOTE_ID;

  const { data: noteRows } = useNote(isNew ? '' : routeNoteId);
  const existing = noteRows[0];
  const goBack = useGoBack(routes.deckDetail(deckId));

  const handleSave = useCallback(
    (noteType: EditableNoteType, fields: Record<string, unknown>) => {
      const savedId = saveNote({ noteId: isNew ? null : routeNoteId, deckId, noteType, fields });

      if (savedId === null) {
        Alert.alert(tCommon('error.saveFailedTitle'), tCommon('error.saveFailedDescription'));
        return;
      }

      goBack();
    },
    [deckId, goBack, isNew, routeNoteId, tCommon],
  );

  const handleDelete = useCallback(() => {
    if (!deleteNote(routeNoteId)) {
      Alert.alert(tCommon('error.deleteFailedTitle'), tCommon('error.deleteFailedDescription'));
      return;
    }

    goBack();
  }, [goBack, routeNoteId, tCommon]);

  if (!isNew && existing === undefined) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <NoteForm
      key={existing?.id ?? NEW_NOTE_ID}
      initialValues={existing === undefined ? EMPTY_NOTE_FORM_VALUES : toNoteFormValues(existing)}
      isNew={isNew}
      onSave={handleSave}
      onDelete={handleDelete}
      onBack={goBack}
    />
  );
};
