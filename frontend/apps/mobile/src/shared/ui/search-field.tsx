import type { RefObject } from 'react';
import { TextInput, View } from 'react-native';

import { FrostedSurface } from './frosted-surface';
import { Icon } from './icon';

const ICON_SIZE = 18;
const FIELD_HEIGHT = 44;

export type SearchFieldSurface = 'neutral' | 'frosted';

export interface SearchFieldProps {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  autoFocus?: boolean;
  inputRef?: RefObject<TextInput | null>;
  surface?: SearchFieldSurface;
}

export const SearchField = ({
  value,
  onChangeText,
  placeholder,
  autoFocus = false,
  inputRef,
  surface = 'neutral',
}: SearchFieldProps) => {
  const content = (
    <>
      <Icon name="search" size={ICON_SIZE} className="text-muted" />

      <TextInput
        ref={inputRef}
        className="h-[44px] flex-1 text-input text-foreground"
        placeholderClassName="text-muted"
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        value={value}
        onChangeText={onChangeText}
        returnKeyType="search"
        autoFocus={autoFocus}
      />
    </>
  );

  if (surface !== 'frosted') {
    return (
      <View className="h-[44px] flex-row items-center gap-2 rounded-full bg-neutral px-[14px]">
        {content}
      </View>
    );
  }

  return (
    <FrostedSurface cornerRadius={FIELD_HEIGHT / 2} style={{ height: FIELD_HEIGHT, flex: 1 }}>
      <View className="flex-1 flex-row items-center gap-2 px-[14px]">{content}</View>
    </FrostedSurface>
  );
};
