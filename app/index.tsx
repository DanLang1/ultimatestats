import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { ThemedView } from '@/components/ThemedView';
import { useTheme } from '@/context/ThemeContext';
import { useActiveGameSession } from '@/hooks/useActiveGameSession';
import { useTrackedTutorialStore } from '@/store/tutorialStore';

export default function IndexRoute() {
  const { palette } = useTheme();
  const activeSession = useActiveGameSession();
  const { hasHydrated, hasSeenOnboarding } = useTrackedTutorialStore();

  if (!hasHydrated) {
    return (
      <ThemedView style={[styles.container, { backgroundColor: palette.background }]}>
        <ActivityIndicator color={palette.accent} />
      </ThemedView>
    );
  }

  if (!hasSeenOnboarding) {
    return <Redirect href="/tutorial-intro" />;
  }

  return <Redirect href={activeSession.route} />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
