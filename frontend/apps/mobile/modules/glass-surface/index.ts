import { requireNativeModule } from 'expo';

import type { GlassFadeEdge, GlassStyle, GlassSurfaceViewProps } from './src/GlassSurface.types';
import { GlassSurfaceView } from './src/GlassSurfaceView';

interface GlassSurfaceNativeModule {
  isSupported: boolean;
}

const nativeModule = requireNativeModule<GlassSurfaceNativeModule>('GlassSurface');

export const isGlassSupported: boolean = nativeModule.isSupported;

export { GlassSurfaceView };
export type { GlassFadeEdge, GlassStyle, GlassSurfaceViewProps };
