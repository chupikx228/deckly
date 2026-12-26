import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import {
  CARD_FACE_KIND,
  CLOZE_SYNTAX_EXAMPLE,
  CLOZE_SYNTAX_HINT,
  FORWARD_ORDINAL,
  deriveCardOrdinals,
  getCardFaces,
  safeParseTypedNote,
  validateClozeText,
  type CardFaces,
  type TextCardFaces,
} from '@/entities/note';
import { NOTE_TYPE, NOTE_TYPE_HINT_KEY } from '@/shared/config';
import { BackHeader, Button, Screen, Text, TextField } from '@/shared/ui';

import {
  EDITABLE_NOTE_TYPES,
  NOTE_TYPE_LABEL_KEY,
  type EditableNoteType,
  type NoteFormValues,
} from '../model/note-form-values';
import { CardPreview } from './card-preview';
import { NoteTypeRow } from './note-type-row';

export interface NoteFormProps {
  initialValues: NoteFormValues;
  isNew: boolean;
  onSave: (noteType: EditableNoteType, fields: Record<string, unknown>) => void;
  onDelete: () => void;
  onBack: () => void;
}

const SECTION_GAP = 20;
const FIELD_GAP = 8;
const FIELD_PADDING = 14;
const QUESTION_HEIGHT = 76;
const ANSWER_HEIGHT = 52;

const multilineStyle = (fontSize: number, lineHeight: number, minHeight: number) => ({
  fontSize,
  lineHeight,
  minHeight,
  paddingTop: FIELD_PADDING - (lineHeight - fontSize),
});

const QUESTION_FIELD = multilineStyle(17, 24, QUESTION_HEIGHT);
const EXTRA_FIELD = multilineStyle(16, 22, QUESTION_HEIGHT);
const ANSWER_FIELD = { fontSize: 17, minHeight: ANSWER_HEIGHT } as const;

const toTextPreview = (faces: CardFaces): TextCardFaces | null => {
  if (faces.kind === CARD_FACE_KIND.TEXT) {
    return faces;
  }

  if (faces.kind === CARD_FACE_KIND.TYPE_IN) {
    return {
      kind: CARD_FACE_KIND.TEXT,
      question: faces.question,
      answer: faces.answer,
      hint: faces.hint,
    };
  }

  return null;
};

export const NoteForm = ({ initialValues, isNew, onSave, onDelete, onBack }: NoteFormProps) => {
  const { t } = useTranslation('deck');
  const { t: tCommon } = useTranslation('common');
  const { t: tGeneration } = useTranslation('generation');

  const [noteType, setNoteType] = useState<EditableNoteType>(initialValues.noteType);
  const [front, setFront] = useState(initialValues.front);
  const [back, setBack] = useState(initialValues.back);
  const [text, setText] = useState(initialValues.text);
  const [extra, setExtra] = useState(initialValues.extra);

  const isCloze = noteType === NOTE_TYPE.CLOZE;

  const fields = useMemo(
    () => (isCloze ? { text, extra } : { front, back, extra }),
    [back, extra, front, isCloze, text],
  );

  const typedNote = useMemo(() => safeParseTypedNote(noteType, fields), [fields, noteType]);
  const clozeError = isCloze && text.trim().length > 0 ? validateClozeText(text) : null;
  const cardCount = typedNote === null ? 0 : deriveCardOrdinals(typedNote).length;
  const canSave = typedNote !== null && clozeError === null && cardCount > 0;

  const previewFaces = useMemo(() => {
    if (typedNote === null || clozeError !== null) {
      return null;
    }

    const [firstOrdinal] = deriveCardOrdinals(typedNote);

    return toTextPreview(getCardFaces(typedNote, firstOrdinal ?? FORWARD_ORDINAL));
  }, [clozeError, typedNote]);

  const typeOptions = useMemo(
    () =>
      EDITABLE_NOTE_TYPES.map((type) => ({
        value: type,
        label: tGeneration(NOTE_TYPE_LABEL_KEY[type]),
        description: t(NOTE_TYPE_HINT_KEY[type]),
      })),
    [t, tGeneration],
  );

  const handleSave = useCallback(() => {
    if (canSave) {
      onSave(noteType, fields);
    }
  }, [canSave, fields, noteType, onSave]);

  return (
    <Screen
      scrollable
      headerFade
      edges={['top', 'bottom']}
      header={
        <BackHeader
          onBack={onBack}
          accessibilityLabel={tCommon('actions.back')}
          title={isNew ? t('note.newTitle') : t('note.editTitle')}
          action={
            <Button
              label={tCommon('actions.save')}
              size="pill"
              fullWidth={false}
              disabled={!canSave}
              onPress={handleSave}
            />
          }
        />
      }
      footer={
        <View className="gap-2">
          {canSave ? (
            <Text variant="caption" className="text-center">
              {t('note.cardCount', { count: cardCount })}
            </Text>
          ) : null}

          {isNew ? null : (
            <Button label={t('actions.deleteNote')} variant="ghost" onPress={onDelete} />
          )}
        </View>
      }
    >
      <View style={{ gap: SECTION_GAP, paddingTop: SECTION_GAP }}>
        <NoteTypeRow
          label={t('note.typeLabel')}
          hint={t('note.typeHint')}
          value={noteType}
          valueLabel={tGeneration(NOTE_TYPE_LABEL_KEY[noteType])}
          options={typeOptions}
          closeLabel={tCommon('actions.close')}
          onChange={setNoteType}
        />

        {isCloze ? (
          <View style={{ gap: FIELD_GAP }}>
            <TextField
              label={t('note.textLabel')}
              placeholder={t('note.textPlaceholder', { example: CLOZE_SYNTAX_EXAMPLE })}
              value={text}
              multiline
              autoFocus={isNew}
              style={QUESTION_FIELD}
              onChangeText={setText}
              {...(clozeError === null ? {} : { error: t('note.clozeInvalid') })}
            />
            <Text muted className="mx-[16px] text-[13px] leading-[18px]">
              {t('note.clozeHelp', { syntax: CLOZE_SYNTAX_HINT })}
            </Text>
          </View>
        ) : (
          <>
            <TextField
              label={t('note.frontLabel')}
              placeholder={t('note.frontPlaceholder')}
              value={front}
              multiline
              autoFocus={isNew}
              style={QUESTION_FIELD}
              onChangeText={setFront}
            />
            <TextField
              label={t('note.backLabel')}
              placeholder={t('note.backPlaceholder')}
              value={back}
              style={ANSWER_FIELD}
              onChangeText={setBack}
            />
          </>
        )}

        <TextField
          label={t('note.extraLabel')}
          placeholder={t('note.extraPlaceholder')}
          value={extra}
          multiline
          style={EXTRA_FIELD}
          onChangeText={setExtra}
        />

        <View style={{ gap: FIELD_GAP }}>
          <Text variant="label" muted className="ml-[16px] font-normal">
            {t('note.previewLabel')}
          </Text>

          <CardPreview faces={previewFaces} emptyLabel={t('note.previewEmpty')} />
        </View>
      </View>
    </Screen>
  );
};
