import { ScrollView, useWindowDimensions, View } from 'react-native';

import { DeckCard, type DeckBadge, type DeckSummary } from '@/entities/deck';
import { BottomSheet, Text } from '@/shared/ui';

const LIST_HEIGHT_RATIO = 0.52;
const ROW_GAP = 14;

export interface BreakdownRowView {
  readonly deck: DeckSummary;
  readonly badge: DeckBadge;
  readonly line: string;
  readonly caption?: string | undefined;
}

export interface DeckBreakdownSheetProps {
  visible: boolean;
  title: string;
  subtitle: string;
  hint: string | null;
  rows: readonly BreakdownRowView[];
  missingLabel: string | null;
  closeLabel: string;
  onClose: () => void;
  onOpenDeck: (deckId: string) => void;
}

export const DeckBreakdownSheet = ({
  visible,
  title,
  subtitle,
  hint,
  rows,
  missingLabel,
  closeLabel,
  onClose,
  onOpenDeck,
}: DeckBreakdownSheetProps) => {
  const { height } = useWindowDimensions();

  return (
    <BottomSheet visible={visible} title={title} closeLabel={closeLabel} onClose={onClose}>
      <View className="-mt-2 mb-3 flex-row items-baseline justify-between gap-3">
        <Text variant="caption" className="flex-1">
          {hint}
        </Text>

        <Text variant="caption">{subtitle}</Text>
      </View>

      <ScrollView
        style={{ maxHeight: height * LIST_HEIGHT_RATIO }}
        contentContainerStyle={{ gap: ROW_GAP }}
        showsVerticalScrollIndicator={false}
      >
        {rows.map((row) => (
          <DeckCard
            key={row.deck.id}
            deck={row.deck}
            onPress={onOpenDeck}
            preview={row.line}
            badge={row.badge}
            caption={row.caption}
          />
        ))}

        {missingLabel === null ? null : (
          <Text variant="caption" className="px-1 pt-1">
            {missingLabel}
          </Text>
        )}
      </ScrollView>
    </BottomSheet>
  );
};
