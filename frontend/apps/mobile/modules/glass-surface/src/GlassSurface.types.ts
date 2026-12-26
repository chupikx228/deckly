import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export type GlassStyle = 'regular' | 'clear' | 'material';

export type GlassFadeEdge = 'none' | 'top' | 'bottom';

export interface GlassSurfaceViewProps {
  glassStyle?: GlassStyle;
  tintColor?: string | undefined;
  opaqueColor?: string | undefined;
  interactive?: boolean;
  cornerRadius?: number;
  fadeEdge?: GlassFadeEdge;
  fadeStart?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}
