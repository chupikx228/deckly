import type { ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';

import { GlassFade } from './glass-fade';

export interface ScreenOverlayProps {
  header?: ReactNode | undefined;
  fade: boolean;
  safeTop: number;
  solidHeight: number;
  onHeaderLayout: (event: LayoutChangeEvent) => void;
}

export const ScreenOverlay = ({
  header,
  fade,
  safeTop,
  solidHeight,
  onHeaderLayout,
}: ScreenOverlayProps) => (
  <View pointerEvents="box-none" className="absolute left-0 right-0 top-0">
    {fade ? <GlassFade solidHeight={solidHeight} /> : null}
    <View pointerEvents="none" style={{ height: safeTop }} />

    {header === undefined ? null : (
      <View className="px-gutter pt-2" onLayout={onHeaderLayout}>
        {header}
      </View>
    )}
  </View>
);
