import { useEffect } from 'react';

import { useNow } from '@/hooks/useTimer';
import { getGameClockSecondsLeft } from '@/lib/basic/gameClockUtils';
import { useTrackedGameStore } from '@/store/basic/gameStore';
import { useTrackedSettingsStore } from '@/store/settingsStore';

/**
 * The basic game clock (hard cap countdown). Seconds left derive from the persisted deadline, so
 * the store is written only on start, pause, reset, and the two one-shot transitions below.
 */
export function useGameTimer() {
  const { hardCapMins, softCapMins } = useTrackedSettingsStore();
  const {
    timerEndTime,
    timerTimeLeft,
    softCapPending,
    setSoftCapPending,
    startGameClock,
    pauseGameClock,
    expireGameClock,
    resetGameClock,
  } = useTrackedGameStore();

  const isActive = timerEndTime !== null;
  const now = useNow(isActive);
  const timeLeft = getGameClockSecondsLeft({ timerEndTime, timerTimeLeft }, now);

  // Soft cap pending and hard cap expiry are the clock's only store writes while it runs. They
  // are checked against the wall clock on every tick so a delayed or backgrounded tick still
  // lands them, and they are idempotent when several screens mount this hook at once.
  const shouldMarkSoftCapPending = isActive && !softCapPending && timeLeft <= softCapMins * 60;
  const hasExpired = isActive && timeLeft === 0;

  useEffect(() => {
    if (shouldMarkSoftCapPending) setSoftCapPending(true);
  }, [shouldMarkSoftCapPending, setSoftCapPending]);

  useEffect(() => {
    if (hasExpired) expireGameClock();
  }, [hasExpired, expireGameClock]);

  const toggleTimer = () => {
    if (isActive) pauseGameClock();
    else startGameClock();
  };

  const resetTimer = () => {
    resetGameClock(hardCapMins * 60);
  };

  return {
    timeLeft,
    isActive,
    toggleTimer,
    resetTimer,
  };
}
