import { Ionicons } from '@expo/vector-icons';
import { cssInterop } from 'nativewind';
import type { ComponentProps } from 'react';

const IoniconsBase = cssInterop(Ionicons, {
  className: { target: false, nativeStyleToProp: { color: true } },
});

export type IconProps = ComponentProps<typeof IoniconsBase>;

const DEFAULT_SIZE = 24;

export const Icon = ({ size = DEFAULT_SIZE, style, ...rest }: IconProps) => (
  <IoniconsBase size={size} style={[{ lineHeight: size }, style]} {...rest} />
);
