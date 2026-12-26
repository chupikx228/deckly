import { useColorScheme } from 'nativewind';
import { StyleSheet, View } from 'react-native';

import { GLASS_FADE_SCRIM, GLASS_FADE_TAIL, SCREEN_FADE } from '@/shared/config';

import {
  GlassSurfaceView,
  type GlassFadeEdge,
  type GlassStyle,
} from '../../../modules/glass-surface';

export interface GlassFadeProps {
  edge?: Exclude<GlassFadeEdge, 'none'>;
  solidHeight: number;
  fadeLength?: number;
  glassStyle?: GlassStyle;
}

export const GlassFade = ({
  edge = 'top',
  solidHeight,
  fadeLength = GLASS_FADE_TAIL,
  glassStyle = 'material',
}: GlassFadeProps) => {
  const { colorScheme } = useColorScheme();
  const height = solidHeight + fadeLength;
  const isDark = colorScheme === 'dark';
  const scrim = isDark ? GLASS_FADE_SCRIM.dark : GLASS_FADE_SCRIM.light;

  return (
    <View
      pointerEvents="none"
      style={[
        { position: 'absolute', left: 0, right: 0, height },
        edge === 'top' ? { top: 0 } : { bottom: 0 },
      ]}
    >
      <GlassSurfaceView
        glassStyle={glassStyle}
        tintColor={scrim}
        opaqueColor={isDark ? SCREEN_FADE.dark : SCREEN_FADE.light}
        fadeEdge={edge}
        fadeStart={solidHeight / height}
        cornerRadius={0}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
};
