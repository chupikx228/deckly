import { useColorScheme } from 'nativewind';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { GLASS_OPAQUE, SCREEN_FADE } from '@/shared/config';

import {
  GlassSurfaceView,
  isGlassSupported,
  type GlassStyle,
} from '../../../modules/glass-surface';

export interface GlassSurfaceProps {
  children?: ReactNode;
  cornerRadius: number;
  glassStyle?: GlassStyle;
  tintColor?: string | undefined;
  opaqueColor?: string | undefined;
  interactive?: boolean;
  style?: StyleProp<ViewStyle>;
}

const toOpaqueColor = (glassStyle: GlassStyle, isDark: boolean): string => {
  if (glassStyle === 'material') return isDark ? SCREEN_FADE.dark : SCREEN_FADE.light;
  return isDark ? GLASS_OPAQUE.dark : GLASS_OPAQUE.light;
};

export const GlassSurface = ({
  children,
  cornerRadius,
  glassStyle = 'regular',
  tintColor,
  opaqueColor,
  interactive = false,
  style,
}: GlassSurfaceProps) => {
  const { colorScheme } = useColorScheme();

  return (
    <View style={style}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <GlassSurfaceView
          glassStyle={glassStyle}
          tintColor={tintColor}
          opaqueColor={opaqueColor ?? toOpaqueColor(glassStyle, colorScheme === 'dark')}
          interactive={interactive}
          cornerRadius={cornerRadius}
          style={StyleSheet.absoluteFill}
        />
      </View>
      {children}
    </View>
  );
};

export { isGlassSupported };
