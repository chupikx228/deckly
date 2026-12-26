import { useCallback, useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';

import { ErrorGlow } from './error-glow';
import { Text } from './text';

const FIELD_RADIUS = 20;
const RING_WIDTH = 2;
const HALO_SPREAD = 7;
const HALO_OPACITY = 0.32;

export interface TextFieldProps extends Omit<TextInputProps, 'className'> {
  label?: string;
  error?: string;
  multiline?: boolean;
}

type FocusHandler = NonNullable<TextInputProps['onFocus']>;
type BlurHandler = NonNullable<TextInputProps['onBlur']>;

const borderClass = (error: string | undefined, isFocused: boolean): string => {
  if (error !== undefined) {
    return 'border-transparent';
  }

  return isFocused ? 'border-[1.5px] border-primary' : 'border-border';
};

const layer = (spread: number, opacity: number) => ({
  position: 'absolute' as const,
  top: -spread,
  left: -spread,
  right: -spread,
  bottom: -spread,
  borderRadius: FIELD_RADIUS + spread,
  overflow: 'hidden' as const,
  opacity,
});

export const TextField = ({
  label,
  error,
  multiline = false,
  onFocus,
  onBlur,
  ...rest
}: TextFieldProps) => {
  const [isFocused, setIsFocused] = useState(false);

  const handleFocus = useCallback<FocusHandler>(
    (event) => {
      setIsFocused(true);
      onFocus?.(event);
    },
    [onFocus],
  );

  const handleBlur = useCallback<BlurHandler>(
    (event) => {
      setIsFocused(false);
      onBlur?.(event);
    },
    [onBlur],
  );

  return (
    <View className="gap-[8px]">
      {label !== undefined ? (
        <Text variant="label" muted className="ml-[16px] font-normal">
          {label}
        </Text>
      ) : null}

      <View>
        {error === undefined ? null : (
          <>
            <View pointerEvents="none" style={layer(HALO_SPREAD, HALO_OPACITY)}>
              <ErrorGlow />
            </View>
            <View pointerEvents="none" style={layer(RING_WIDTH, 1)}>
              <ErrorGlow />
            </View>
          </>
        )}

        <TextInput
          className={[
            'rounded-[20px] border bg-surface px-[16px] py-[14px] text-[16px] text-foreground',
            multiline ? 'min-h-28' : 'min-h-12',
            borderClass(error, isFocused),
          ].join(' ')}
          placeholderClassName="text-muted"
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          onFocus={handleFocus}
          onBlur={handleBlur}
          {...rest}
        />
      </View>

      {error !== undefined ? (
        <Text variant="caption" className="!text-danger">
          {error}
        </Text>
      ) : null}
    </View>
  );
};
