import { Fragment } from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from './icon';
import { Text } from './text';
import type { OptionItem } from './option-list';

export interface ToggleListProps<Value extends string> {
  options: readonly OptionItem<Value>[];
  values: readonly Value[];
  onToggle: (value: Value) => void;
}

export const ToggleList = <Value extends string>({
  options,
  values,
  onToggle,
}: ToggleListProps<Value>) => (
  <View className="overflow-hidden rounded-card border border-border">
    {options.map((option, index) => {
      const isSelected = values.includes(option.value);

      return (
        <Fragment key={option.value}>
          {index === 0 ? null : <View className="ml-gutter h-px bg-border" />}

          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isSelected }}
            onPress={() => {
              onToggle(option.value);
            }}
            className={[
              'min-h-[64px] flex-row items-center gap-3 px-4 py-2.5',
              isSelected ? 'bg-primary-soft' : 'bg-surface',
            ].join(' ')}
          >
            <View className="flex-1 gap-0.5">
              <Text variant="label" className={isSelected ? 'text-primary' : 'text-foreground'}>
                {option.label}
              </Text>

              {option.description === undefined ? null : (
                <Text variant="footnote">{option.description}</Text>
              )}
            </View>

            {isSelected ? (
              <Icon name="checkmark-circle" size={22} className="text-primary" />
            ) : (
              <View className="h-5 w-5 rounded-full border-2 border-border" />
            )}
          </Pressable>
        </Fragment>
      );
    })}
  </View>
);
