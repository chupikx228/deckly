import { Pressable } from 'react-native';

import { Text } from './text';
import { GLYPH, VectorIcon, type GlyphId } from './vector-icon';

const ROW_HEIGHT = 48;
const CHEVRON_SIZE = 14;
const CHEVRON_STROKE = 2.4;

export interface DisclosureRowProps {
  label: string;
  value: string;
  onPress: () => void;
  divided?: boolean;
  glyph?: GlyphId;
  expanded?: boolean;
}

export const DisclosureRow = ({
  label,
  value,
  onPress,
  divided = false,
  glyph = GLYPH.CHEVRON_RIGHT,
  expanded,
}: DisclosureRowProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={`${label}: ${value}`}
    {...(expanded === undefined ? {} : { accessibilityState: { expanded } })}
    onPress={onPress}
    style={{ minHeight: ROW_HEIGHT }}
    className={[
      'flex-row items-center gap-[12px] px-[16px] active:bg-primary-soft',
      divided ? 'border-t border-border' : '',
    ].join(' ')}
  >
    <Text variant="body" className="shrink-0 leading-[22px]">
      {label}
    </Text>

    <Text variant="body" muted numberOfLines={1} className="flex-1 text-right leading-[22px]">
      {value}
    </Text>

    <VectorIcon
      glyph={glyph}
      size={CHEVRON_SIZE}
      strokeWidth={CHEVRON_STROKE}
      className="text-muted"
    />
  </Pressable>
);
