import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { SCREEN, TABS, type TabScreenId } from '@/shared/config';
import { ChatHistoryHost } from '@/widgets/chat-history';

import { GlassTabBar } from './glass-tab-bar';

const TAB_TITLE_KEY = {
  [SCREEN.HOME]: 'tabs.home',
  [SCREEN.DECKS]: 'tabs.decks',
  [SCREEN.PROFILE]: 'tabs.profile',
} as const satisfies Record<TabScreenId, string>;

export const TabsLayout = () => {
  const { t } = useTranslation('navigation');

  return (
    <ChatHistoryHost>
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <GlassTabBar {...props} />}>
        {TABS.map((tab) => (
          <Tabs.Screen
            key={tab.id}
            name={tab.routeName}
            options={{ title: t(TAB_TITLE_KEY[tab.id]) }}
          />
        ))}
      </Tabs>
    </ChatHistoryHost>
  );
};
