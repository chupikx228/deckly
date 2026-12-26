import { useColorScheme } from 'nativewind';
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

import { GLASS_SHADOW, GLASS_TINT } from '@/shared/config';

import { GlassSurface } from './glass-surface';

export interface FrostedSurfaceProps {
  children: ReactNode;
  cornerRadius: number;
  style?: StyleProp<ViewStyle>;
}

export const FrostedSurface = ({ children, cornerRadius, style }: FrostedSurfaceProps) => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === 'dark';

  return (
    <GlassSurface
      cornerRadius={cornerRadius}
      tintColor={isDark ? GLASS_TINT.dark : GLASS_TINT.light}
      interactive
      style={[
        {
          shadowColor: GLASS_SHADOW.color,
          shadowOffset: GLASS_SHADOW.offset,
          shadowRadius: GLASS_SHADOW.radius,
          shadowOpacity: GLASS_SHADOW.opacity,
        },
        style,
      ]}
    >
      {children}
    </GlassSurface>
  );
};
