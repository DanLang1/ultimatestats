import { BreakCountdownHeader } from '@/components/basic/scoreboard/BreakCountdownHeader';
import { useTheme } from '@/context/ThemeContext';
import { useHalftimeTimer } from '@/hooks/basic/useHalftimeTimer';

/** The panel header during the halftime break: its countdown, adjusted in whole minutes. */
export function HalftimeHeader() {
  const { palette } = useTheme();
  const timer = useHalftimeTimer();

  let countdownColor: string = palette.textInverse;
  if (timer.isOvertime) {
    countdownColor = palette.danger;
  } else if (timer.isComplete) {
    countdownColor = palette.success;
  }

  return (
    <BreakCountdownHeader
      testID="between-points-halftime"
      title="Halftime"
      breakName="halftime"
      adjustStepLabel="one minute"
      formattedTime={timer.formattedTime}
      countdownColor={countdownColor}
      isRunning={timer.isRunning}
      canDecrement={timer.canDecrement}
      canIncrement={timer.canIncrement}
      onToggle={timer.toggleTimer}
      onDecrement={() => timer.adjustTimer(-1)}
      onIncrement={() => timer.adjustTimer(1)}
    />
  );
}
