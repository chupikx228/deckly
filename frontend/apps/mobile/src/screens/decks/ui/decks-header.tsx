import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { MOTION } from '@/shared/config';
import { GLYPH, ICON_BUTTON_DIAMETER, IconButton, Text } from '@/shared/ui';

export interface DecksHeaderProps {
  isSearching: boolean;
  onOpenSearch: () => void;
}

const fade = {
  entering: FadeIn.duration(MOTION.SEARCH_FADE_MS).reduceMotion(ReduceMotion.System),
  exiting: FadeOut.duration(MOTION.SEARCH_FADE_MS).reduceMotion(ReduceMotion.System),
};

export const DecksHeader = ({ isSearching, onOpenSearch }: DecksHeaderProps) => {
  const { t } = useTranslation('deck');
  const hidden = useSharedValue(0);

  useEffect(() => {
    hidden.value = withTiming(isSearching ? 1 : 0, {
      duration: MOTION.SEARCH_FADE_MS,
      reduceMotion: ReduceMotion.System,
    });
  }, [hidden, isSearching]);

  const buttonStyle = useAnimatedStyle(() => ({ opacity: 1 - hidden.value }));

  return (
    <View
      className="flex-row items-center justify-between"
      style={{ minHeight: isSearching ? 0 : ICON_BUTTON_DIAMETER }}
    >
      {isSearching ? (
        <Animated.View
          key="search"
          entering={fade.entering}
          exiting={fade.exiting}
          className="pb-1"
        >
          <Text variant="caption">{t('list.all')}</Text>
        </Animated.View>
      ) : (
        <Animated.View key="browse" entering={fade.entering} exiting={fade.exiting}>
          <Text variant="display">{t('list.all')}</Text>
        </Animated.View>
      )}

      <Animated.View
        pointerEvents={isSearching ? 'none' : 'auto'}
        className="absolute bottom-0 right-0 top-0 justify-center"
        style={buttonStyle}
      >
        <IconButton
          glyph={GLYPH.SEARCH}
          surface="glass"
          accessibilityLabel={t('list.search')}
          onPress={onOpenSearch}
        />
      </Animated.View>
    </View>
  );
};
