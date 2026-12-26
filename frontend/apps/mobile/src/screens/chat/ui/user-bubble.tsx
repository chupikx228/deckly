import { Text } from '@/shared/ui';

export interface UserBubbleProps {
  text: string;
}

export const UserBubble = ({ text }: UserBubbleProps) => (
  <Text className="max-w-[280px] self-end rounded-[20px] rounded-br-md bg-primary px-4 py-2.5 text-white">
    {text}
  </Text>
);
