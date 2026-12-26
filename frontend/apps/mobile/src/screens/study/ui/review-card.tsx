import type { Source } from '@deckly/api-contract';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from 'react-native-reanimated';

import { NoteImage, type DisplayMedia } from '@/entities/media';
import { CARD_FACE_KIND, SourceCitation, type CardFaces } from '@/entities/note';
import { MOTION } from '@/shared/config';
import { Text } from '@/shared/ui';
import { OcclusionView } from '@/widgets/occlusion';

import { ChoiceFace } from './choice-face';
import { TypeInFace } from './type-in-face';

const MIN_CARD_HEIGHT = 220;
const PERSPECTIVE = 1200;
const HALF_TURN = 180;
const MIDPOINT = 0.5;
const SETTLED_START = 0;
const SETTLED_END = 1;

const askedQuestion = (faces: CardFaces): string =>
  faces.kind === CARD_FACE_KIND.OCCLUSION ? '' : faces.question;

const cardMinHeight = (faces: CardFaces): { minHeight?: number } =>
  faces.kind === CARD_FACE_KIND.CHOICE ? {} : { minHeight: MIN_CARD_HEIGHT };

const isAnsweredFace = (faces: CardFaces): boolean =>
  faces.kind === CARD_FACE_KIND.TYPE_IN || faces.kind === CARD_FACE_KIND.CHOICE;

interface FaceProps {
  faces: CardFaces;
  isRevealed: boolean;
}

const TypeIn = ({ faces, isRevealed }: FaceProps) =>
  faces.kind === CARD_FACE_KIND.TYPE_IN ? (
    <TypeInFace faces={faces} isRevealed={isRevealed} />
  ) : null;

const Choice = ({ faces, isRevealed, onReveal }: FaceProps & { onReveal: () => void }) =>
  faces.kind === CARD_FACE_KIND.CHOICE ? (
    <ChoiceFace faces={faces} isRevealed={isRevealed} onReveal={onReveal} />
  ) : null;

const isSettled = (progress: number): boolean => {
  'worklet';

  return progress === SETTLED_START || progress === SETTLED_END;
};

interface OcclusionProps {
  faces: CardFaces;
  image: DisplayMedia | null;
  isRevealed: boolean;
  unavailableLabel: string;
}

const Occlusion = ({ faces, image, isRevealed, unavailableLabel }: OcclusionProps) => {
  if (faces.kind !== CARD_FACE_KIND.OCCLUSION) {
    return null;
  }

  if (image === null) {
    return (
      <Text variant="body" muted>
        {unavailableLabel}
      </Text>
    );
  }

  return (
    <OcclusionView
      media={image}
      regions={faces.regions}
      askedOrdinal={faces.askedOrdinal}
      isRevealed={isRevealed}
      unavailableLabel={unavailableLabel}
    />
  );
};

export interface ReviewCardProps {
  faces: CardFaces;
  image: DisplayMedia | null;
  isRevealed: boolean;
  source: Source | undefined;
  unavailableLabel: string;
  onReveal: () => void;
}

export const ReviewCard = ({
  faces,
  image,
  isRevealed,
  source,
  unavailableLabel,
  onReveal,
}: ReviewCardProps) => {
  const isOcclusion = faces.kind === CARD_FACE_KIND.OCCLUSION;
  const isAnswered = isAnsweredFace(faces);
  const [showAnswer, setShowAnswer] = useState(false);

  const turn = useDerivedValue(() =>
    withTiming(isRevealed ? 1 : 0, { duration: MOTION.CARD_FLIP_MS }),
  );

  useAnimatedReaction(
    () => turn.value >= MIDPOINT,
    (isPastMidpoint, previous) => {
      if (previous !== null && isPastMidpoint !== previous) {
        runOnJS(setShowAnswer)(isPastMidpoint);
      }
    },
  );

  const turnStyle = useAnimatedStyle(() => ({
    transform: isSettled(turn.value)
      ? []
      : [
          { perspective: PERSPECTIVE },
          { rotateY: `${interpolate(turn.value, [0, 1], [0, HALF_TURN])}deg` },
        ],
  }));

  const faceStyle = useAnimatedStyle(() => ({
    transform:
      isSettled(turn.value) || turn.value <= MIDPOINT
        ? []
        : [{ perspective: PERSPECTIVE }, { rotateY: `${HALF_TURN}deg` }],
  }));

  return (
    <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
      <Animated.View style={turnStyle}>
        <Pressable
          accessible={false}
          disabled={isRevealed || isAnswered}
          onPress={onReveal}
          className="justify-center rounded-review border border-border bg-surface p-5"
          style={cardMinHeight(faces)}
        >
          <Animated.View className="gap-4" style={faceStyle}>
            {isOcclusion ? (
              <Occlusion
                faces={faces}
                image={image}
                isRevealed={showAnswer}
                unavailableLabel={unavailableLabel}
              />
            ) : (
              <Text variant="title">{askedQuestion(faces)}</Text>
            )}

            <TypeIn faces={faces} isRevealed={showAnswer} />

            {showAnswer ? (
              <View className={isAnswered ? 'gap-2' : 'gap-2 border-t border-border pt-4'}>
                {faces.kind === CARD_FACE_KIND.TEXT ? (
                  <Text variant="heading" className="!text-primary">
                    {faces.answer}
                  </Text>
                ) : null}

                {image === null || isOcclusion ? null : <NoteImage media={image} />}

                {faces.hint === null ? null : (
                  <Text variant="body" muted>
                    {faces.hint}
                  </Text>
                )}

                {source === undefined ? null : <SourceCitation source={source} withIcon />}
              </View>
            ) : null}
          </Animated.View>
        </Pressable>
      </Animated.View>

      <Choice faces={faces} isRevealed={isRevealed} onReveal={onReveal} />
    </ScrollView>
  );
};
