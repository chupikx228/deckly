import { useCallback, useMemo } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import type { ImageOcclusionRegion } from '@/entities/note';
import { Text } from '@/shared/ui';

import { moveRegion, resizeRegion, type Size } from '../model/geometry';

const HANDLE_SIZE = 28;
const HANDLE_DOT = 'h-4 w-4 rounded-full border-2 border-primary-foreground bg-primary';

export interface RegionBoxProps {
  region: ImageOcclusionRegion;
  frame: Size;
  isSelected: boolean;
  onSelect: (ordinal: number) => void;
  onChange: (region: ImageOcclusionRegion) => void;
}

export const RegionBox = ({ region, frame, isSelected, onSelect, onChange }: RegionBoxProps) => {
  const moveX = useSharedValue(0);
  const moveY = useSharedValue(0);
  const growX = useSharedValue(0);
  const growY = useSharedValue(0);

  const handleSelect = useCallback(() => {
    onSelect(region.ordinal);
  }, [onSelect, region.ordinal]);

  const dragGesture = useMemo(
    () =>
      Gesture.Pan()
        .onBegin(() => {
          moveX.value = 0;
          moveY.value = 0;
          handleSelect();
        })
        .onUpdate((event) => {
          moveX.value = event.translationX;
          moveY.value = event.translationY;
        })
        .onEnd((event) => {
          moveX.value = 0;
          moveY.value = 0;
          onChange(
            moveRegion(region, event.translationX / frame.width, event.translationY / frame.height),
          );
        })
        .runOnJS(true),
    [frame.height, frame.width, handleSelect, moveX, moveY, onChange, region],
  );

  const resizeGesture = useMemo(
    () =>
      Gesture.Pan()
        .onBegin(() => {
          growX.value = 0;
          growY.value = 0;
        })
        .onUpdate((event) => {
          growX.value = event.translationX;
          growY.value = event.translationY;
        })
        .onEnd((event) => {
          growX.value = 0;
          growY.value = 0;
          onChange(
            resizeRegion(
              region,
              event.translationX / frame.width,
              event.translationY / frame.height,
            ),
          );
        })
        .runOnJS(true),
    [frame.height, frame.width, growX, growY, onChange, region],
  );

  const boxStyle = useAnimatedStyle(() => ({
    left: region.x * frame.width + moveX.value,
    top: region.y * frame.height + moveY.value,
    width: Math.max(region.width * frame.width + growX.value, 1),
    height: Math.max(region.height * frame.height + growY.value, 1),
  }));

  const handleStyle = useMemo(
    () => ({
      width: HANDLE_SIZE,
      height: HANDLE_SIZE,
      right: -HANDLE_SIZE / 2,
      bottom: -HANDLE_SIZE / 2,
    }),
    [],
  );

  return (
    <GestureDetector gesture={dragGesture}>
      <Animated.View
        style={boxStyle}
        className={[
          'absolute justify-end overflow-hidden rounded-sm border-2',
          isSelected ? 'border-primary bg-primary/70' : 'border-white/70 bg-occlusion/70',
        ].join(' ')}
      >
        {region.label === undefined ? null : (
          <Text variant="caption" numberOfLines={1} className="px-1 text-white">
            {region.label}
          </Text>
        )}

        {isSelected ? (
          <GestureDetector gesture={resizeGesture}>
            <Animated.View style={handleStyle} className="absolute items-center justify-center">
              <Animated.View className={HANDLE_DOT} />
            </Animated.View>
          </GestureDetector>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
};
