import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { isAnswerMatch, type TypeInCardFaces } from '@/entities/note';
import { Text, TextField } from '@/shared/ui';

export interface TypeInFaceProps {
  faces: TypeInCardFaces;
  isRevealed: boolean;
}

export const TypeInFace = ({ faces, isRevealed }: TypeInFaceProps) => {
  const { t } = useTranslation('study');
  const [typed, setTyped] = useState('');

  const isCorrect = isAnswerMatch(typed, faces.answer);

  return (
    <View className="gap-2 border-t border-border pt-4">
      <TextField
        value={typed}
        onChangeText={setTyped}
        editable={!isRevealed}
        placeholder={t('session.typeAnswerPlaceholder')}
        autoCapitalize="none"
        autoCorrect={false}
        {...(isRevealed ? { label: t('session.yourAnswer') } : {})}
      />

      {isRevealed ? (
        <View className="gap-2">
          <Text variant="label" className={isCorrect ? '!text-success' : '!text-danger'}>
            {isCorrect ? t('session.answerMatched') : t('session.answerMissed')}
          </Text>

          <Text variant="heading" className="!text-primary">
            {faces.answer}
          </Text>
        </View>
      ) : null}
    </View>
  );
};
