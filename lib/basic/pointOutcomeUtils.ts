export type PointOutcome = {
  label: string;
  isPositive: boolean;
};

export function getPointOutcome(
  scoringTeam: 'team1' | 'team2',
  offensiveTeam: 'team1' | 'team2',
  turnoverCount: number,
): PointOutcome {
  const weScored = scoringTeam === 'team1';
  const weStartedOnOffense = offensiveTeam === 'team1';

  if (weStartedOnOffense) {
    if (weScored) {
      return turnoverCount === 0
        ? { label: 'Clean hold', isPositive: true }
        : { label: 'Dirty hold', isPositive: true };
    }
    return { label: 'Broken', isPositive: false };
  }
  if (weScored) {
    return { label: 'Break', isPositive: true };
  }
  return { label: 'Opp hold', isPositive: false };
}
