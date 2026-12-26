import { requireNativeView } from 'expo';

import type { GlassSurfaceViewProps } from './GlassSurface.types';

export const GlassSurfaceView = requireNativeView<GlassSurfaceViewProps>('GlassSurface');
