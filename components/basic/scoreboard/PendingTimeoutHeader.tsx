import { BreakCountdownHeader } from '@/components/basic/scoreboard/BreakCountdownHeader';
import { useTheme } from '@/context/ThemeContext';
import { useTimeoutTimer } from '@/hooks/basic/useTimeoutTimer';
import { useTrackedGameStore } from '@/store/basic/gameStore';
import { useCurrentTeam } from '@/store/teamStore';

const TIMEOUT_ADJUST_SECONDS = 10;
const TIMEOUT_WARNING_SECONDS = 15;

/** The header for a timeout in progress: whose it is, and its countdown. */
export function PendingTimeoutHeader() {
  const { palette } = useTheme();
  const currentTeam = useCurrentTeam();
  const { events, team2Name } = useTrackedGameStore();
  const timer = useTimeoutTimer();

  // Nothing else is recorded while a timeout runs, so it is the last event.
  const timeoutEvent = events.at(-1);
  if (timeoutEvent?.type !== 'timeout') {
    throw new Error('A pending timeout must be the last event.');
  }
  const teamName = timeoutEvent.team === 'team1' ? currentTeam.name : team2Name;

  let countdownColor: string = palette.text;
  if (timer.isOvertime) {
    countdownColor = palette.danger;
  } else if (timer.timeLeft <= TIMEOUT_WARNING_SECONDS) {
    countdownColor = palette.warning;
  }

  return (
    <BreakCountdownHeader
      testID="pending-timeout"
      title="Timeout"
      subtitle={teamName}
      breakName="timeout"
      adjustStepLabel={`${TIMEOUT_ADJUST_SECONDS} seconds`}
      formattedTime={timer.formattedTime}
      countdownColor={countdownColor}
      isRunning={timer.isRunning}
      canDecrement={timer.canDecrement}
      canIncrement={timer.canIncrement}
      onToggle={timer.toggleTimer}
      onDecrement={() => timer.adjustTimer(-TIMEOUT_ADJUST_SECONDS)}
      onIncrement={() => timer.adjustTimer(TIMEOUT_ADJUST_SECONDS)}
    />
  );
}
