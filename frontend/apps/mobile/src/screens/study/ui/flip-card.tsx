import { Pressable, ScrollView } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from 'react-native-reanimated';

import { NoteImage, type DisplayMedia } from '@/entities/media';
import { CARD_FACE_KIND, type CardFaces } from '@/entities/note';
import { Text } from '@/shared/ui';
import { OcclusionView } from '@/widgets/occlusion';

const FLIP_DURATION_MS = 340;
const PERSPECTIVE = 1200;

const FACE_CLASS =
  'absolute inset-0 items-center justify-center rounded-card border border-border bg-surface p-6';

interface FaceProps {
  faces: CardFaces;
  image: DisplayMedia | null;
  isRevealed: boolean;
  unavailableLabel: string;
}

const Occlusion = ({ faces, image, isRevealed, unavailableLabel }: FaceProps) => {
  if (faces.kind !== CARD_FACE_KIND.OCCLUSION) {
    return null;
  }

  if (image === null) {
    return (
      <Text variant="body" muted className="text-center">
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

const QuestionFace = (props: FaceProps) => {
  if (props.faces.kind === CARD_FACE_KIND.OCCLUSION) {
    return <Occlusion {...props} />;
  }

  return (
    <Text variant="title" className="text-center">
      {props.faces.question}
    </Text>
  );
};

const AnswerFace = (props: FaceProps) => {
  const { faces, image } = props;

  if (faces.kind === CARD_FACE_KIND.OCCLUSION) {
    return (
      <>
        <Occlusion {...props} />

        {faces.hint === null ? null : (
          <Text variant="body" muted className="text-center">
            {faces.hint}
          </Text>
        )}
      </>
    );
  }

  return (
    <>
      <Text variant="title" className="text-center">
        {faces.answer}
      </Text>

      {image === null ? null : <NoteImage media={image} />}

      {faces.hint === null ? null : (
        <Text variant="body" muted className="text-center">
          {faces.hint}
        </Text>
      )}
    </>
  );
};

export interface FlipCardProps {
  faces: CardFaces;
  image: DisplayMedia | null;
  isRevealed: boolean;
  revealLabel: string;
  unavailableLabel: string;
  onReveal: () => void;
}

export const FlipCard = ({
  faces,
  image,
  isRevealed,
  revealLabel,
  unavailableLabel,
  onReveal,
}: FlipCardProps) => {
  const progress = useDerivedValue(() =>
    withTiming(isRevealed ? 1 : 0, { duration: FLIP_DURATION_MS }),
  );

  const frontStyle = useAnimatedStyle(() => ({
    backfaceVisibility: 'hidden',
    opacity: progress.value < 0.5 ? 1 : 0,
    transform: [
      { perspective: PERSPECTIVE },
      { rotateY: `${interpolate(progress.value, [0, 1], [0, 180])}deg` },
    ],
  }));

  const backStyle = useAnimatedStyle(() => ({
    backfaceVisibility: 'hidden',
    opacity: progress.value < 0.5 ? 0 : 1,
    transform: [
      { perspective: PERSPECTIVE },
      { rotateY: `${interpolate(progress.value, [0, 1], [180, 360])}deg` },
    ],
  }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={revealLabel}
      disabled={isRevealed}
      onPress={onReveal}
      className="flex-1"
    >
      <Animated.View className={FACE_CLASS} style={frontStyle}>
        <ScrollView
          className="w-full"
          contentContainerClassName="grow items-center justify-center"
          showsVerticalScrollIndicator={false}
        >
          <QuestionFace
            faces={faces}
            image={image}
            isRevealed={false}
            unavailableLabel={unavailableLabel}
          />
        </ScrollView>

        <Text variant="caption" className="mt-4">
          {revealLabel}
        </Text>
      </Animated.View>

      <Animated.View className={FACE_CLASS} style={backStyle}>
        <ScrollView
          className="w-full"
          contentContainerClassName="grow items-center justify-center gap-3"
          showsVerticalScrollIndicator={false}
        >
          <AnswerFace faces={faces} image={image} isRevealed unavailableLabel={unavailableLabel} />
        </ScrollView>
      </Animated.View>
    </Pressable>
  );
};
