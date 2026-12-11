import { Redirect, usePathname } from 'expo-router';

import LiveScoreboard from '@/components/basic/scoreboard/LiveScoreboard';
import { useStatsTutorialPending } from '@/hooks/basic/useStatsTutorialPending';
import { useTrackedGameStore } from '@/store/basic/gameStore';

export default function BasicScoreboard() {
  const { currentGameStatus, isPostGameFlowPending } = useTrackedGameStore();
  const statsTutorialPending = useStatsTutorialPending();
  const pathname = usePathname();

  if (currentGameStatus === 'finished' && pathname === '/scoreboard') {
    if (isPostGameFlowPending) {
      return <Redirect href="/game-complete" />;
    }

    return <Redirect href="/dashboard" />;
  }

  // The app can be closed on pre-game; Start is what copies its settings into the live game.
  if (currentGameStatus === 'fresh' && pathname === '/scoreboard') {
    return <Redirect href="/pre-game-confirm" />;
  }

  if (statsTutorialPending) {
    return (
      <Redirect href={{ pathname: '/tutorial-stat-intro', params: { origin: 'onboarding' } }} />
    );
  }

  return <LiveScoreboard />;
}
