import type { ReactNode } from 'react';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

export interface ScreenBodyProps {
  children: ReactNode;
  scrollable: boolean;
  topInset: number;
  bottomInset: number;
  lift: SharedValue<number>;
  className?: string | undefined;
}

export const ScreenBody = ({
  children,
  scrollable,
  topInset,
  bottomInset,
  lift,
  className,
}: ScreenBodyProps) => {
  const scrollStyle = useAnimatedStyle(() => ({ paddingBottom: lift.value }));
  const viewStyle = useAnimatedStyle(() => ({ paddingBottom: bottomInset + lift.value }));

  return scrollable ? (
    <Animated.ScrollView
      className="flex-1"
      style={scrollStyle}
      contentContainerClassName={['px-gutter pb-section', className ?? 'gap-4'].join(' ')}
      contentContainerStyle={{ paddingBottom: bottomInset, paddingTop: topInset }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </Animated.ScrollView>
  ) : (
    <Animated.View
      className={['flex-1 px-gutter', className ?? ''].join(' ')}
      style={[{ paddingTop: topInset }, viewStyle]}
    >
      {children}
    </Animated.View>
  );
};
