import { router } from 'expo-router';

import { useAlert } from '@/components/ui/AlertProvider';
import { getRecordedGameClockSecondsLeft } from '@/lib/basic/gameClockUtils';
import { canTriggerHalftimeEarly } from '@/lib/basic/halftimeUtils';
import { useTrackedGameStore } from '@/store/basic/gameStore';

export function useHalftimeEarly() {
  const { showAlert } = useAlert();
  const {
    gameHalf,
    events,
    autoHalftimeEnabled,
    team1Score,
    team2Score,
    gameTo,
    timerTimeLeft,
    triggerHalftimeEarly,
  } = useTrackedGameStore();

  const guardState = {
    autoHalftimeEnabled,
    gameHalf,
    team1Score,
    team2Score,
    gameTo,
    events,
  };
  const canTriggerEarly = canTriggerHalftimeEarly(
    guardState,
    getRecordedGameClockSecondsLeft({ timerTimeLeft }),
  );

  const confirmHalftimeEarly = () => {
    showAlert({
      title: 'Start 2nd Half Early?',
      message: 'This will mark the last goal as halftime and begin the halftime break now.',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Start 2nd Half',
          style: 'default',
          onPress: () => {
            triggerHalftimeEarly();
            router.back();
          },
        },
      ],
    });
  };

  return {
    canTriggerHalftimeEarly: canTriggerEarly,
    confirmHalftimeEarly,
  };
}
