import { View } from 'react-native';

import { Icon, Text } from '@/shared/ui';

export interface AssistantNoticeProps {
  text: string;
}

export const AssistantNotice = ({ text }: AssistantNoticeProps) => (
  <View className="flex-row items-start gap-2.5">
    <View className="h-7 w-7 items-center justify-center rounded-full bg-primary-soft">
      <Icon name="sparkles" size={16} className="text-primary" />
    </View>

    <Text className="mt-0.5 flex-1">{text}</Text>
  </View>
);
