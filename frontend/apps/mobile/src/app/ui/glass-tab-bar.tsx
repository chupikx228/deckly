import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import * as Haptics from 'expo-haptics';
import { useColorScheme } from 'nativewind';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type LayoutChangeEvent, Pressable, type TextStyle, View } from 'react-native';
import Animated, {
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { useBuildingThreads } from '@/entities/chat';
import { useDeckSearchStore } from '@/features/deck-search';
import {
  MOTION,
  SCREEN,
  TAB_BAR_LAYOUT,
  TAB_BAR_TINT,
  TABS,
  type TabIconName,
} from '@/shared/config';
import { GlassSurface, TAB_ICON_NAME, TabIcon, Text, type TabIconId } from '@/shared/ui';

const HIDDEN_OFFSET = TAB_BAR_LAYOUT.BOTTOM + TAB_BAR_LAYOUT.HEIGHT;

const TAB_LABEL: TextStyle = { fontSize: 10, lineHeight: 12, fontWeight: '600' };

const ICON_FOR_TAB: Readonly<Record<TabIconName, TabIconId>> = {
  home: TAB_ICON_NAME.HOME,
  layers: TAB_ICON_NAME.DECKS,
  user: TAB_ICON_NAME.PROGRESS,
};

interface TabItemProps {
  label: string;
  icon: TabIconId;
  index: number;
  stride: number;
  translateX: SharedValue<number>;
  selected: boolean;
  activeColor: string;
  inactiveColor: string;
  badgeLabel?: string | undefined;
  onSelect: () => void;
}

const TabItem = ({
  label,
  icon,
  index,
  stride,
  translateX,
  selected,
  activeColor,
  inactiveColor,
  badgeLabel,
  onSelect,
}: TabItemProps) => {
  const activeStyle = useAnimatedStyle(() => {
    if (stride <= 0) {
      return { opacity: 0 };
    }

    const distance = Math.abs(translateX.value - index * stride);

    return { opacity: Math.max(0, Math.min(1, 1 - distance / stride)) };
  });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={badgeLabel === undefined ? label : `${label}, ${badgeLabel}`}
      onPress={onSelect}
      className="flex-1 items-center justify-center gap-0.5"
    >
      <TabIcon name={icon} color={inactiveColor} />
      <Text variant="caption" style={[TAB_LABEL, { color: inactiveColor }]}>
        {label}
      </Text>

      <Animated.View
        pointerEvents="none"
        className="absolute inset-0 items-center justify-center gap-0.5"
        style={activeStyle}
      >
        <TabIcon name={icon} color={activeColor} />
        <Text variant="caption" style={[TAB_LABEL, { color: activeColor }]}>
          {label}
        </Text>
      </Animated.View>

      {badgeLabel === undefined ? null : (
        <View
          pointerEvents="none"
          className="absolute left-1/2 rounded-full bg-accent"
          style={{
            top: TAB_BAR_LAYOUT.BADGE_TOP,
            marginLeft: TAB_BAR_LAYOUT.BADGE_OFFSET,
            width: TAB_BAR_LAYOUT.BADGE_SIZE,
            height: TAB_BAR_LAYOUT.BADGE_SIZE,
          }}
        />
      )}
    </Pressable>
  );
};

export const GlassTabBar = ({ state, descriptors, navigation }: BottomTabBarProps) => {
  const { t } = useTranslation('navigation');
  const { colorScheme } = useColorScheme();
  const { data: building } = useBuildingThreads();
  const isSearching = useDeckSearchStore((state) => state.isOpen);
  const tint = colorScheme === 'dark' ? TAB_BAR_TINT.dark : TAB_BAR_TINT.light;

  const [trackWidth, setTrackWidth] = useState(0);
  const translateX = useSharedValue(0);
  const hidden = useSharedValue(0);
  const initialized = useRef(false);

  useEffect(() => {
    hidden.value = withSpring(isSearching ? 1 : 0, {
      ...MOTION.SLIDE,
      reduceMotion: ReduceMotion.System,
    });
  }, [hidden, isSearching]);

  const hideStyle = useAnimatedStyle(() => ({
    opacity: 1 - hidden.value,
    transform: [{ translateY: hidden.value * HIDDEN_OFFSET }],
  }));

  const items = state.routes.flatMap((route, index) => {
    const descriptor = descriptors[route.key];
    const tab = TABS.find((entry) => entry.routeName === route.name);

    if (descriptor === undefined || tab === undefined) {
      return [];
    }

    return [
      {
        key: route.key,
        name: route.name,
        index,
        id: tab.id,
        icon: tab.icon,
        title: descriptor.options.title,
      },
    ];
  });

  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.index === state.index),
  );
  const trackInner = trackWidth - TAB_BAR_LAYOUT.PADDING * 2;
  const itemWidth =
    items.length > 0 ? (trackInner - TAB_BAR_LAYOUT.GAP * (items.length - 1)) / items.length : 0;
  const stride = itemWidth + TAB_BAR_LAYOUT.GAP;

  useEffect(() => {
    const target = activeIndex * stride;

    if (!initialized.current) {
      translateX.value = target;

      if (trackWidth > 0) {
        initialized.current = true;
      }

      return;
    }

    translateX.value = withSpring(target, {
      ...MOTION.SLIDE,
      reduceMotion: ReduceMotion.System,
    });
  }, [activeIndex, stride, trackWidth, translateX]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const handleLayout = (event: LayoutChangeEvent) => {
    setTrackWidth(event.nativeEvent.layout.width);
  };

  return (
    <Animated.View
      pointerEvents={isSearching ? 'none' : 'box-none'}
      style={[
        { position: 'absolute', left: 0, right: 0, bottom: 0, height: HIDDEN_OFFSET },
        hideStyle,
      ]}
    >
      <GlassSurface
        cornerRadius={TAB_BAR_LAYOUT.RADIUS}
        interactive
        style={{
          position: 'absolute',
          left: TAB_BAR_LAYOUT.INSET,
          right: TAB_BAR_LAYOUT.INSET,
          bottom: TAB_BAR_LAYOUT.BOTTOM,
          height: TAB_BAR_LAYOUT.HEIGHT,
        }}
      >
        <View
          onLayout={handleLayout}
          className="flex-1 flex-row"
          style={{ padding: TAB_BAR_LAYOUT.PADDING, gap: TAB_BAR_LAYOUT.GAP }}
        >
          {itemWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              className="absolute"
              style={[
                {
                  top: TAB_BAR_LAYOUT.PADDING,
                  bottom: TAB_BAR_LAYOUT.PADDING,
                  left: TAB_BAR_LAYOUT.PADDING,
                  width: itemWidth,
                  borderRadius: TAB_BAR_LAYOUT.ITEM_RADIUS,
                  backgroundColor: tint.activeSoft,
                },
                thumbStyle,
              ]}
            />
          ) : null}

          {items.map((item) => (
            <TabItem
              key={item.key}
              label={item.title ?? item.name}
              icon={ICON_FOR_TAB[item.icon]}
              index={items.indexOf(item)}
              stride={stride}
              translateX={translateX}
              selected={item.index === state.index}
              activeColor={tint.active}
              inactiveColor={tint.inactive}
              badgeLabel={
                item.id === SCREEN.HOME && building.length > 0 ? t('tabs.building') : undefined
              }
              onSelect={() => {
                const event = navigation.emit({
                  type: 'tabPress',
                  target: item.key,
                  canPreventDefault: true,
                });

                if (item.index === state.index || event.defaultPrevented) {
                  return;
                }

                void Haptics.selectionAsync();
                navigation.navigate(item.name);
              }}
            />
          ))}
        </View>
      </GlassSurface>
    </Animated.View>
  );
};
