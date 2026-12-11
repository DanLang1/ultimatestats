import { isGameActive } from '@/lib/basic/gameUtils';
import { useTrackedGameStore } from '@/store/basic/gameStore';
import { useTrackedSettingsStore } from '@/store/settingsStore';

export function useIsGameActive(): boolean {
  const { timerEndTime, team1Score, team2Score, currentLine, pointLines } = useTrackedGameStore();
  const { firstPointRatio } = useTrackedSettingsStore();

  return isGameActive({
    isGameClockRunning: timerEndTime !== null,
    team1Score,
    team2Score,
    firstPointRatio,
    currentLine,
    pointLines,
  });
}
