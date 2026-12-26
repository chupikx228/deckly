import { Pressable, View, type TextStyle } from 'react-native';

import { GLYPH, Text, VectorIcon } from '@/shared/ui';

const ROW_HEIGHT = 56;
const BUTTON_WIDTH = 36;
const BUTTON_HEIGHT = 32;
const TRACK_RADIUS = 18;
const BUTTON_RADIUS = 16;
const SIGN_SIZE = 16;
const SIGN_STROKE = 2.2;
const VALUE_MIN_WIDTH = 32;

const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

interface SignButtonProps {
  glyph: typeof GLYPH.ADD | typeof GLYPH.MINUS;
  accessibilityLabel: string;
  disabled: boolean;
  onPress: () => void;
}

const SignButton = ({ glyph, accessibilityLabel, disabled, onPress }: SignButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}
    style={{ width: BUTTON_WIDTH, height: BUTTON_HEIGHT, borderRadius: BUTTON_RADIUS }}
    className="items-center justify-center"
  >
    <VectorIcon
      glyph={glyph}
      size={SIGN_SIZE}
      strokeWidth={SIGN_STROKE}
      className={disabled ? 'text-muted' : 'text-foreground'}
    />
  </Pressable>
);

export interface StepperRowProps {
  label: string;
  value: string;
  atMin: boolean;
  atMax: boolean;
  decreaseLabel: string;
  increaseLabel: string;
  onDecrease: () => void;
  onIncrease: () => void;
  divided?: boolean;
}

export const StepperRow = ({
  label,
  value,
  atMin,
  atMax,
  decreaseLabel,
  increaseLabel,
  onDecrease,
  onIncrease,
  divided = false,
}: StepperRowProps) => (
  <View
    style={{ minHeight: ROW_HEIGHT }}
    className={[
      'flex-row items-center gap-3 pl-4 pr-2',
      divided ? 'border-t border-border' : '',
    ].join(' ')}
  >
    <Text variant="body" className="flex-1">
      {label}
    </Text>

    <View
      style={{ borderRadius: TRACK_RADIUS }}
      className="flex-row items-center gap-0.5 bg-neutral p-0.5"
    >
      <SignButton
        glyph={GLYPH.MINUS}
        accessibilityLabel={decreaseLabel}
        disabled={atMin}
        onPress={onDecrease}
      />

      <Text
        variant="body"
        style={[TABULAR, { minWidth: VALUE_MIN_WIDTH }]}
        className="text-center font-semibold"
      >
        {value}
      </Text>

      <SignButton
        glyph={GLYPH.ADD}
        accessibilityLabel={increaseLabel}
        disabled={atMax}
        onPress={onIncrease}
      />
    </View>
  </View>
);
