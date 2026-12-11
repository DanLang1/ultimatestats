import { Tabs } from 'expo-router';

import HubTabBar from '@/components/navigation/HubTabBar';
import { useTheme } from '@/context/ThemeContext';

export const unstable_settings = { anchor: '(home)' };

export default function HubLayout() {
  const { palette } = useTheme();

  return (
    <Tabs
      backBehavior="history"
      tabBar={(props) => <HubTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: palette.background },
      }}>
      <Tabs.Screen name="(home)" options={{ title: 'Home', tabBarButtonTestID: 'hub-tab-home' }} />
      <Tabs.Screen name="(game)" options={{ title: 'Game', tabBarButtonTestID: 'hub-tab-game' }} />
      <Tabs.Screen
        name="(analytics)"
        options={{ title: 'Stats', tabBarButtonTestID: 'hub-tab-stats' }}
      />
      <Tabs.Screen name="(team)" options={{ title: 'Team', tabBarButtonTestID: 'hub-tab-team' }} />
    </Tabs>
  );
}
