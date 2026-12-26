import { useColorScheme } from 'nativewind';
import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View, type TextStyle } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { DECK_STACK, MOTION } from '@/shared/config';
import { DECK_SOURCE_KIND } from '@/shared/db';
import { GLYPH, Icon, PressableScale, Text, VectorIcon } from '@/shared/ui';

import { toDeckAccent } from '../model/deck-accent';
import type { DeckSummary } from '../model/deck.types';

const CHAT_ICON_SIZE = 20;

const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

const EDGE_CLASS = 'border border-t-0 border-border bg-surface';

const edgeRadius = (order: number): number =>
  DECK_STACK.EDGE_RADIUS - (order - 1) * DECK_STACK.EDGE_RADIUS_STEP;

export const DECK_BADGE_TONE = {
  NEUTRAL: 'neutral',
  AGAIN: 'again',
  HARD: 'hard',
  GOOD: 'good',
  EASY: 'easy',
} as const;

export type DeckBadgeTone = (typeof DECK_BADGE_TONE)[keyof typeof DECK_BADGE_TONE];

export interface DeckBadge {
  readonly value: number;
  readonly tone: DeckBadgeTone;
}

const BADGE_CLASS: Readonly<Record<DeckBadgeTone, string>> = {
  [DECK_BADGE_TONE.NEUTRAL]: 'bg-neutral',
  [DECK_BADGE_TONE.AGAIN]: 'bg-rating-again/15',
  [DECK_BADGE_TONE.HARD]: 'bg-rating-hard/15',
  [DECK_BADGE_TONE.GOOD]: 'bg-rating-good/15',
  [DECK_BADGE_TONE.EASY]: 'bg-rating-easy/15',
};

const BADGE_TEXT_CLASS: Readonly<Record<DeckBadgeTone, string>> = {
  [DECK_BADGE_TONE.NEUTRAL]: '!text-foreground',
  [DECK_BADGE_TONE.AGAIN]: '!text-rating-again',
  [DECK_BADGE_TONE.HARD]: '!text-rating-hard',
  [DECK_BADGE_TONE.GOOD]: '!text-rating-good',
  [DECK_BADGE_TONE.EASY]: '!text-rating-easy',
};

interface FaceSlotProps {
  deck: DeckSummary;
  badge: DeckBadge | undefined;
  chatLabel: string;
  onOpenChat: (() => void) | undefined;
}

const FaceSlot = ({ deck, badge, chatLabel, onOpenChat }: FaceSlotProps) => {
  if (badge !== undefined) {
    return <CountBadge badge={badge} />;
  }

  return (
    <>
      {onOpenChat === undefined ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={chatLabel}
          hitSlop={8}
          onPress={onOpenChat}
          className="h-8 w-8 items-center justify-center rounded-full bg-neutral"
        >
          <VectorIcon glyph={GLYPH.CHAT} size={CHAT_ICON_SIZE} className="text-foreground" />
        </Pressable>
      )}

      {deck.dueCards > 0 ? (
        <View className="h-7 min-w-[32px] items-center justify-center rounded-[14px] bg-primary px-2.5">
          <Text variant="label" style={TABULAR} className="font-semibold text-primary-foreground">
            {deck.dueCards}
          </Text>
        </View>
      ) : null}

      {deck.totalCards > 0 && deck.dueCards === 0 ? (
        <View className="h-7 w-7 items-center justify-center rounded-[14px] bg-success-soft">
          <Icon name="checkmark" size={16} className="text-success" />
        </View>
      ) : null}
    </>
  );
};

const CountBadge = ({ badge }: { badge: DeckBadge }) => (
  <View
    className={[
      'h-7 min-w-[32px] items-center justify-center rounded-[14px] px-2.5',
      BADGE_CLASS[badge.tone],
    ].join(' ')}
  >
    <Text
      variant="label"
      style={TABULAR}
      className={['font-semibold', BADGE_TEXT_CLASS[badge.tone]].join(' ')}
    >
      {badge.value}
    </Text>
  </View>
);

const SETTLE = { ...MOTION.DECK_SETTLE.SPRING, reduceMotion: ReduceMotion.System };

const toDelay = (cardDelay: number | null, order: number): number | null =>
  cardDelay === null ? null : cardDelay + order * MOTION.DECK_SETTLE.EDGE_STAGGER_MS;

const toCardDelay = (appearIndex: number | undefined): number | null =>
  appearIndex === undefined
    ? null
    : Math.min(appearIndex, MOTION.DECK_SETTLE.STAGGER_LIMIT) * MOTION.DECK_SETTLE.CARD_STAGGER_MS;

interface StackEdgeProps {
  order: number;
  delay: number | null;
  press: SharedValue<number>;
}

const StackEdge = ({ order, delay, press }: StackEdgeProps) => {
  const settle = useSharedValue(delay === null ? 1 : 0);

  useEffect(() => {
    if (delay !== null) {
      settle.value = 0;
      settle.value = withDelay(delay, withSpring(1, SETTLE));
    }
  }, [delay, settle]);

  const style = useAnimatedStyle(() => {
    const hidden = 1 - settle.value;
    const fan = order % 2 === 1 ? MOTION.DECK_SETTLE.EDGE_FAN : -MOTION.DECK_SETTLE.EDGE_FAN;
    const tuck = DECK_STACK.EDGE_HEIGHT * order + MOTION.DECK_SETTLE.EDGE_TUCK;

    return {
      opacity: settle.value,
      transform: [
        { translateY: -hidden * tuck - press.value * MOTION.DECK_SETTLE.PRESS_TUCK * order },
        { translateX: hidden * fan },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        {
          height: DECK_STACK.EDGE_HEIGHT,
          marginHorizontal: DECK_STACK.EDGE_INSET * order,
          borderBottomLeftRadius: edgeRadius(order),
          borderBottomRightRadius: edgeRadius(order),
        },
        style,
      ]}
      className={EDGE_CLASS}
    />
  );
};

interface StackEdgesProps {
  total: number;
  cardDelay: number | null;
  press: SharedValue<number>;
}

const StackEdges = ({ total, cardDelay, press }: StackEdgesProps) => (
  <>
    <StackEdge order={1} delay={toDelay(cardDelay, 1)} press={press} />

    {total >= DECK_STACK.SECOND_EDGE_FROM ? (
      <StackEdge order={2} delay={toDelay(cardDelay, 2)} press={press} />
    ) : null}

    {total >= DECK_STACK.THIRD_EDGE_FROM ? (
      <StackEdge order={3} delay={toDelay(cardDelay, 3)} press={press} />
    ) : null}
  </>
);

export interface DeckCardProps {
  deck: DeckSummary;
  onPress: (deckId: string) => void;
  preview?: string | null | undefined;
  threadId?: string | null | undefined;
  onOpenChat?: ((threadId: string) => void) | undefined;
  appearIndex?: number | undefined;
  badge?: DeckBadge | undefined;
  caption?: string | undefined;
}

export const DeckCard = ({
  deck,
  onPress,
  preview,
  threadId,
  onOpenChat,
  appearIndex,
  badge,
  caption,
}: DeckCardProps) => {
  const { t } = useTranslation('deck');
  const { colorScheme } = useColorScheme();
  const appear = useSharedValue(appearIndex === undefined ? 1 : 0);
  const press = useSharedValue(0);

  const cardDelay = toCardDelay(appearIndex);

  useEffect(() => {
    if (cardDelay !== null) {
      appear.value = 0;
      appear.value = withDelay(cardDelay, withSpring(1, SETTLE));
    }
  }, [appear, cardDelay]);

  const cardStyle = useAnimatedStyle(() => {
    const hidden = 1 - appear.value;

    return {
      opacity: appear.value,
      transform: [
        { translateY: hidden * -MOTION.DECK_SETTLE.CARD_RISE },
        { scale: 1 - hidden * (1 - MOTION.DECK_SETTLE.CARD_SCALE) },
      ],
    };
  });

  const handlePressIn = useCallback(() => {
    press.value = withTiming(1, {
      duration: MOTION.PRESS_IN_MS,
      reduceMotion: ReduceMotion.System,
    });
  }, [press]);

  const handlePressOut = useCallback(() => {
    press.value = withSpring(0, { ...MOTION.PRESS_RELEASE, reduceMotion: ReduceMotion.System });
  }, [press]);

  const handlePress = useCallback(() => {
    onPress(deck.id);
  }, [deck.id, onPress]);

  const handleOpenChat = useCallback(() => {
    if (threadId !== null && threadId !== undefined) {
      onOpenChat?.(threadId);
    }
  }, [onOpenChat, threadId]);

  const accent = toDeckAccent(deck.id, colorScheme === 'dark');
  const source =
    deck.sourceKind === DECK_SOURCE_KIND.MANUAL ? t('card.sourceManual') : t('card.sourceAi');
  const fallback = deck.totalCards === 0 ? t('card.noCards') : (deck.description ?? source);
  const hasChat = threadId !== null && threadId !== undefined && onOpenChat !== undefined;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={t('card.openDeck', { title: deck.title })}
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
    >
      <Animated.View style={cardStyle}>
        <View style={{ zIndex: 1 }}>
          <View
            style={{ backgroundColor: accent.strip, minHeight: DECK_STACK.STRIP_HEIGHT }}
            className="flex-row items-center gap-2.5 rounded-t-[16px] border border-b-0 border-border px-3.5"
          >
            <Text
              variant="subheadline"
              numberOfLines={1}
              style={{ color: accent.title }}
              className="flex-1"
            >
              {deck.title}
            </Text>

            <Text variant="footnote" style={TABULAR}>
              {caption ?? t('card.countShort', { count: deck.totalCards })}
            </Text>
          </View>

          <View
            style={{ minHeight: DECK_STACK.FACE_HEIGHT }}
            className="flex-row items-center gap-3 rounded-b-[10px] border border-t-0 border-border bg-surface px-3.5 py-2.5"
          >
            <Text variant="footnote" muted numberOfLines={2} className="flex-1">
              {preview ?? fallback}
            </Text>

            <FaceSlot
              deck={deck}
              badge={badge}
              chatLabel={t('card.openChat', { title: deck.title })}
              onOpenChat={hasChat ? handleOpenChat : undefined}
            />
          </View>
        </View>

        <StackEdges total={deck.totalCards} cardDelay={cardDelay} press={press} />
      </Animated.View>
    </PressableScale>
  );
};
