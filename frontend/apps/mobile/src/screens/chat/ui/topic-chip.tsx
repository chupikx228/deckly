import { PressableScale, Text } from '@/shared/ui';

export interface TopicChipProps {
  label: string;
  onPress: (label: string) => void;
}

export const TopicChip = ({ label, onPress }: TopicChipProps) => (
  <PressableScale
    accessibilityRole="button"
    accessibilityLabel={label}
    onPress={() => {
      onPress(label);
    }}
    className="min-h-[44px] justify-center rounded-full border border-border bg-surface px-4"
  >
    <Text variant="subheadline">{label}</Text>
  </PressableScale>
);
