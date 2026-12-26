import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { GLYPH, ICON_BUTTON_DIAMETER, IconButton, Text } from '@/shared/ui';

export interface ChatHeaderProps {
  title: string;
  hasHistory: boolean;
  canStartNewChat: boolean;
  onOpenHistory: () => void;
  onNewChat: () => void;
}

export const ChatHeader = ({
  title,
  hasHistory,
  canStartNewChat,
  onOpenHistory,
  onNewChat,
}: ChatHeaderProps) => {
  const { t } = useTranslation('chat');

  return (
    <View
      className="flex-row items-center justify-between"
      style={{ height: ICON_BUTTON_DIAMETER }}
    >
      <View pointerEvents={hasHistory ? 'auto' : 'none'} style={{ opacity: hasHistory ? 1 : 0 }}>
        <IconButton
          glyph={GLYPH.HISTORY}
          surface="glass"
          accessibilityLabel={t('header.history')}
          onPress={onOpenHistory}
        />
      </View>

      <Text variant="headline" numberOfLines={1} className="mx-3 flex-1 text-center">
        {title}
      </Text>

      <View
        pointerEvents={canStartNewChat ? 'auto' : 'none'}
        style={{ opacity: canStartNewChat ? 1 : 0 }}
      >
        <IconButton
          glyph={GLYPH.NEW_CHAT}
          surface="glass"
          accessibilityLabel={t('header.newChat')}
          onPress={onNewChat}
        />
      </View>
    </View>
  );
};
