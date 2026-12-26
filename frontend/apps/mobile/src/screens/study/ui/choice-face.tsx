import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import type { ChoiceCardFaces } from '@/entities/note';
import { Icon, Text } from '@/shared/ui';

const MARK_SIZE = 18;

const rowClass = (isAnswer: boolean, isChosen: boolean, isRevealed: boolean): string => {
  if (isRevealed && isAnswer) {
    return 'border-[1.5px] border-primary bg-primary-soft';
  }

  if (isRevealed && isChosen) {
    return 'border-[1.5px] border-danger bg-surface';
  }

  return 'border border-border bg-surface';
};

export interface ChoiceFaceProps {
  faces: ChoiceCardFaces;
  isRevealed: boolean;
  onReveal: () => void;
}

export const ChoiceFace = ({ faces, isRevealed, onReveal }: ChoiceFaceProps) => {
  const { t } = useTranslation('study');
  const [chosen, setChosen] = useState<string | null>(null);

  const handleChoose = useCallback(
    (option: string) => {
      if (isRevealed) {
        return;
      }

      setChosen(option);
      onReveal();
    },
    [isRevealed, onReveal],
  );

  return (
    <View className="mt-3 gap-2" accessibilityRole="radiogroup">
      {faces.options.map((option) => {
        const isAnswer = option === faces.answer;
        const isChosen = option === chosen;

        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ selected: isChosen, disabled: isRevealed }}
            onPress={() => {
              handleChoose(option);
            }}
            className={[
              'min-h-[56px] flex-row items-center gap-3 rounded-card px-4 py-2',
              rowClass(isAnswer, isChosen, isRevealed),
            ].join(' ')}
          >
            <Text variant="subtitle" className="flex-1">
              {option}
            </Text>

            {isRevealed && isAnswer ? (
              <View className="flex-row items-center gap-1.5">
                <Icon name="checkmark-circle" size={MARK_SIZE} className="text-primary" />
                <Text variant="caption" className="!text-primary">
                  {t('session.optionCorrect')}
                </Text>
              </View>
            ) : null}

            {isRevealed && isChosen && !isAnswer ? (
              <View className="flex-row items-center gap-1.5">
                <Icon name="close-circle" size={MARK_SIZE} className="text-danger" />
                <Text variant="caption" className="!text-danger">
                  {t('session.optionYours')}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
};
