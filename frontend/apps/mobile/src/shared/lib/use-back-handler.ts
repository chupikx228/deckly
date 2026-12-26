import { useEffect } from 'react';
import { BackHandler } from 'react-native';

const BACK_PRESS_EVENT = 'hardwareBackPress';

export const useBackHandler = (isActive: boolean, onBack: () => void): void => {
  useEffect(() => {
    if (!isActive) {
      return;
    }

    const subscription = BackHandler.addEventListener(BACK_PRESS_EVENT, () => {
      onBack();

      return true;
    });

    return () => {
      subscription.remove();
    };
  }, [isActive, onBack]);
};
