import { Icon, PressableScale, Text } from '@/shared/ui';

export interface CreateDeckRowProps {
  label: string;
  onPress: () => void;
}

export const CreateDeckRow = ({ label, onPress }: CreateDeckRowProps) => (
  <PressableScale
    accessibilityRole="button"
    accessibilityLabel={label}
    onPress={onPress}
    className="min-h-[52px] flex-row items-center justify-center gap-2.5 rounded-[16px] border border-dashed border-border px-3.5 py-2.5"
  >
    <Icon name="add" size={18} className="text-primary" />

    <Text variant="label" className="font-semibold text-primary">
      {label}
    </Text>
  </PressableScale>
);
