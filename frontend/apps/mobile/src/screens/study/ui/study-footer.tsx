import { CARD_FACE_KIND, type CardFaces } from '@/entities/note';
import type { Rating } from '@/shared/config';
import { Button } from '@/shared/ui';

import { RatingBar, type RatingBarProps } from './rating-bar';

export interface StudyFooterProps {
  faces: CardFaces;
  isRevealed: boolean;
  intervals: RatingBarProps['intervals'];
  now: number;
  revealLabel: string;
  onRate: (rating: Rating) => void;
  onReveal: () => void;
}

export const StudyFooter = ({
  faces,
  isRevealed,
  intervals,
  now,
  revealLabel,
  onRate,
  onReveal,
}: StudyFooterProps) => {
  if (isRevealed) {
    return <RatingBar intervals={intervals} now={now} onRate={onRate} />;
  }

  if (faces.kind === CARD_FACE_KIND.CHOICE) {
    return null;
  }

  return <Button label={revealLabel} size="large" onPress={onReveal} />;
};
