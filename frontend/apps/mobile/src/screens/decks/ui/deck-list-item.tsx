import { memo } from 'react';

import { DeckCard, type DeckSummary } from '@/entities/deck';

export interface DeckListItemProps {
  deck: DeckSummary;
  onPress: (deckId: string) => void;
  preview: string | null;
  threadId: string | null;
  onOpenChat: (threadId: string) => void;
  appearIndex: number | undefined;
}

export const DeckListItem = memo(
  ({ deck, onPress, preview, threadId, onOpenChat, appearIndex }: DeckListItemProps) => (
    <DeckCard
      deck={deck}
      onPress={onPress}
      preview={preview}
      threadId={threadId}
      onOpenChat={onOpenChat}
      appearIndex={appearIndex}
    />
  ),
);

DeckListItem.displayName = 'DeckListItem';
