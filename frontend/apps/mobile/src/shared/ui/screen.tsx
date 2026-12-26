import { useColorScheme } from 'nativewind';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets, type Edge, type EdgeInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import {
  SCREEN_FADE,
  SCREEN_FADE_HEIGHT,
  SCREEN_FADE_OPACITY,
  TAB_BAR_CLEARANCE,
} from '@/shared/config';
import { useKeyboardLift } from '@/shared/lib';

import { ScreenBody } from './screen-body';
import { ScreenFooter } from './screen-footer';
import { ScreenOverlay } from './screen-overlay';

const FADE_GRADIENT_ID = 'screen-fade';

const ScreenTopInsetContext = createContext(0);

export const useScreenTopInset = () => useContext(ScreenTopInsetContext);

const BottomFade = () => {
  const { colorScheme } = useColorScheme();
  const color = colorScheme === 'dark' ? SCREEN_FADE.dark : SCREEN_FADE.light;

  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: SCREEN_FADE_HEIGHT }}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={FADE_GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0} />
            <Stop offset="1" stopColor={color} stopOpacity={SCREEN_FADE_OPACITY} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${FADE_GRADIENT_ID})`} />
      </Svg>
    </View>
  );
};

export type ScreenContent = ReactNode | ((topInset: number) => ReactNode);

export interface ScreenProps {
  children: ScreenContent;
  header?: ReactNode | undefined;
  footer?: ReactNode | undefined;
  scrollable?: boolean;
  edges?: readonly Edge[];
  className?: string | undefined;
  underTabBar?: boolean;
  bleedTop?: boolean;
  headerFade?: boolean;
  topGap?: number;
}

const DEFAULT_EDGES: readonly Edge[] = ['top'];

const toClearance = (edges: readonly Edge[], insets: EdgeInsets, underTabBar: boolean): number => {
  if (underTabBar) {
    return TAB_BAR_CLEARANCE;
  }

  return edges.includes('bottom') ? insets.bottom : 0;
};

export const Screen = ({
  children,
  header,
  footer,
  scrollable = false,
  edges = DEFAULT_EDGES,
  className,
  underTabBar = false,
  bleedTop = false,
  headerFade = false,
  topGap = 0,
}: ScreenProps) => {
  const insets = useSafeAreaInsets();
  const [headerHeight, setHeaderHeight] = useState(0);

  const handleHeaderLayout = useCallback((event: LayoutChangeEvent) => {
    setHeaderHeight(event.nativeEvent.layout.height);
  }, []);

  const topInset = insets.top + headerHeight;
  const clearance = toClearance(edges, insets, underTabBar);
  const contentClearance = footer === undefined ? clearance : 0;
  const lift = useKeyboardLift(clearance);
  const body = typeof children === 'function' ? children(topInset) : children;

  return (
    <View className="flex-1 bg-background">
      <ScreenTopInsetContext.Provider value={topInset}>
        <ScreenBody
          scrollable={scrollable}
          topInset={bleedTop ? 0 : topInset + topGap}
          bottomInset={contentClearance}
          lift={lift}
          className={className}
        >
          {body}
        </ScreenBody>
      </ScreenTopInsetContext.Provider>

      <ScreenOverlay
        header={header}
        fade={headerFade}
        safeTop={insets.top}
        solidHeight={topInset}
        onHeaderLayout={handleHeaderLayout}
      />

      {footer === undefined ? null : <ScreenFooter clearance={clearance}>{footer}</ScreenFooter>}

      {underTabBar ? <BottomFade /> : null}
    </View>
  );
};
