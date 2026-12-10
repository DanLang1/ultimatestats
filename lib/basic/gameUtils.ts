import { GenderRatio } from '@/lib/genderRatioUtils';

export interface GameActiveState {
  /** `timerEndTime !== null` on the game store. */
  isGameClockRunning: boolean;
  team1Score: number;
  team2Score: number;
  firstPointRatio: GenderRatio | null;
  currentLine: string[];
  pointLines: { pointNumber: number }[];
}

/**
 * Check if a game is considered "in progress" based on current state.
 */
export function isGameActive(state: GameActiveState): boolean {
  const { isGameClockRunning, team1Score, team2Score, firstPointRatio, currentLine, pointLines } =
    state;

  return (
    isGameClockRunning ||
    team1Score !== 0 ||
    team2Score !== 0 ||
    firstPointRatio !== null ||
    currentLine.length > 0 ||
    pointLines.length > 0
  );
}

export interface GameOverState {
  team1Score: number;
  team2Score: number;
  gameTo: number;
  /** Live seconds left on the game clock, from `getGameClockSecondsLeft`. */
  gameClockSecondsLeft: number;
}

/**
 * Per USAU rules:
 * - Normal: game ends when one team reaches gameTo and is ahead
 * - Softcap: gameTo is adjusted to higherScore + 1 after point completes
 * - Hardcap (clock at 0): game ends if one team is ahead (universe point rule)
 */
export function checkGameOver(state: GameOverState): boolean {
  const { team1Score, team2Score, gameClockSecondsLeft } = state;

  const isHardcap = gameClockSecondsLeft === 0;
  const notTied = team1Score !== team2Score;

  if (isHardcap && notTied) {
    return true;
  }

  return hasReachedGameTo(state);
}

/** One team has reached `gameTo` and is ahead, whatever the game clock says. */
export function hasReachedGameTo({
  team1Score,
  team2Score,
  gameTo,
}: Pick<GameOverState, 'team1Score' | 'team2Score' | 'gameTo'>): boolean {
  const notTied = team1Score !== team2Score;
  return (team1Score >= gameTo || team2Score >= gameTo) && notTied;
}

/**
 * Should only be called when checkGameOver returns true.
 */
export function getWinner(team1Score: number, team2Score: number): 'team1' | 'team2' {
  return team1Score > team2Score ? 'team1' : 'team2';
}
