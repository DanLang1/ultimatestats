import { useTrackedGameStore } from '@/store/basic/gameStore';
import { useTrackedTutorialStore } from '@/store/tutorialStore';

/**
 * Returns true when the stats tutorial is queued and stat tracking is enabled —
 * i.e. the user should be routed to TutorialStatScoreboard instead of a live game.
 */
export function useStatsTutorialPending(): boolean {
  const { statTrackingEnabled } = useTrackedGameStore();
  const { shouldShowStatsTutorialOnNextGameStart } = useTrackedTutorialStore();
  return statTrackingEnabled && shouldShowStatsTutorialOnNextGameStart;
}
