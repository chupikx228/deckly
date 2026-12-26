import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { TextInput } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { GLASS_SHADOW, MOTION, TAB_BAR_LAYOUT } from '@/shared/config';
import { useBackHandler } from '@/shared/lib';
import { GLYPH, ICON_BUTTON_DIAMETER, IconButton, SearchField } from '@/shared/ui';

const HIDDEN_OFFSET =
  TAB_BAR_LAYOUT.BOTTOM + ICON_BUTTON_DIAMETER + GLASS_SHADOW.radius + GLASS_SHADOW.offset.height;

export interface DeckSearchDockProps {
  isOpen: boolean;
  query: string;
  onChangeQuery: (value: string) => void;
  onClose: () => void;
}

export const DeckSearchDock = ({ isOpen, query, onChangeQuery, onClose }: DeckSearchDockProps) => {
  const { t } = useTranslation('deck');
  const inputRef = useRef<TextInput>(null);
  const keyboard = useAnimatedKeyboard();
  const hidden = useSharedValue(1);

  useEffect(() => {
    hidden.value = withSpring(isOpen ? 0 : 1, {
      ...MOTION.SLIDE,
      reduceMotion: ReduceMotion.System,
    });

    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [hidden, isOpen]);

  useBackHandler(isOpen, onClose);

  const dockStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: hidden.value * HIDDEN_OFFSET - keyboard.height.value }],
  }));

  return (
    <Animated.View
      pointerEvents={isOpen ? 'box-none' : 'none'}
      className="absolute bottom-0 left-0 right-0 flex-row items-center gap-2 px-gutter"
      style={[{ paddingBottom: TAB_BAR_LAYOUT.BOTTOM }, dockStyle]}
    >
      <SearchField
        inputRef={inputRef}
        value={query}
        onChangeText={onChangeQuery}
        placeholder={t('list.searchPlaceholder')}
        surface="frosted"
      />

      <IconButton
        glyph={GLYPH.CLOSE}
        surface="frosted"
        accessibilityLabel={t('list.closeSearch')}
        onPress={onClose}
      />
    </Animated.View>
  );
};
