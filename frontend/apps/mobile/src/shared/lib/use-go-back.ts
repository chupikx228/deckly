import { useRouter, type Href } from 'expo-router';
import { useCallback } from 'react';

export const useGoBack = (fallback: Href): (() => void) => {
  const router = useRouter();

  return useCallback(() => {
    if (router.canGoBack()) {
      router.back();

      return;
    }

    router.replace(fallback);
  }, [fallback, router]);
};
