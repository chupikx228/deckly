import { requireNativeModule } from 'expo';

interface WidgetBridgeNativeModule {
  isSupported: boolean;
  writeSnapshot: (json: string) => boolean;
}

const nativeModule = requireNativeModule<WidgetBridgeNativeModule>('WidgetBridge');

export const isWidgetBridgeSupported: boolean = nativeModule.isSupported;

export const writeWidgetSnapshot = (json: string): boolean => nativeModule.writeSnapshot(json);
