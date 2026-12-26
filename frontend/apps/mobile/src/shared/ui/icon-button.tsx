import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';

import { FrostedSurface } from './frosted-surface';
import { GlassSurface } from './glass-surface';
import { Icon } from './icon';
import { VectorIcon, type GlyphId } from './vector-icon';

const TONE_CLASS = {
  default: 'text-foreground',
  primary: 'text-primary',
  danger: 'text-danger',
} as const;

const SURFACE_CLASS = {
  plain: 'active:bg-primary-soft',
  neutral: 'bg-neutral',
  glass: '',
  frosted: '',
} as const;

export type IconButtonTone = keyof typeof TONE_CLASS;
export type IconButtonSurface = keyof typeof SURFACE_CLASS;

export const ICON_BUTTON_DIAMETER = 44;

const DIAMETER = ICON_BUTTON_DIAMETER;
const ICON_SIZE = 26;
const GLYPH_SIZE = 22;
const GLYPH_STROKE = 1.5;

interface IconButtonBaseProps {
  accessibilityLabel: string;
  onPress: () => void;
  tone?: IconButtonTone;
  surface?: IconButtonSurface;
  size?: number;
}

export type IconButtonProps = IconButtonBaseProps &
  (
    | { name: ComponentProps<typeof Icon>['name']; glyph?: undefined }
    | { glyph: GlyphId; name?: undefined }
  );

export const IconButton = ({
  name,
  glyph,
  accessibilityLabel,
  onPress,
  tone = 'default',
  surface = 'plain',
  size,
}: IconButtonProps) => {
  const button = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={12}
      onPress={onPress}
      style={{ height: DIAMETER, width: DIAMETER }}
      className={['items-center justify-center rounded-full', SURFACE_CLASS[surface]].join(' ')}
    >
      {glyph === undefined ? (
        <Icon name={name} size={size ?? ICON_SIZE} className={TONE_CLASS[tone]} />
      ) : (
        <VectorIcon
          glyph={glyph}
          size={size ?? GLYPH_SIZE}
          strokeWidth={GLYPH_STROKE}
          className={TONE_CLASS[tone]}
        />
      )}
    </Pressable>
  );

  if (surface !== 'glass' && surface !== 'frosted') {
    return button;
  }

  const shell = <View className="flex-1 items-center justify-center">{button}</View>;

  if (surface === 'frosted') {
    return (
      <FrostedSurface cornerRadius={DIAMETER / 2} style={{ height: DIAMETER, width: DIAMETER }}>
        {shell}
      </FrostedSurface>
    );
  }

  return (
    <GlassSurface
      cornerRadius={DIAMETER / 2}
      interactive
      style={{ height: DIAMETER, width: DIAMETER }}
    >
      {shell}
    </GlassSurface>
  );
};
