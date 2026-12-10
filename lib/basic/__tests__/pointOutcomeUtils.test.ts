import { getPointOutcome } from '@/lib/basic/pointOutcomeUtils';

describe('getPointOutcome', () => {
  it.each([
    ['team1', 'team1', 0, 'Clean hold', true],
    ['team1', 'team1', 2, 'Dirty hold', true],
    ['team2', 'team1', 0, 'Broken', false],
    ['team1', 'team2', 0, 'Break', true],
    ['team2', 'team2', 0, 'Opp hold', false],
  ] as const)(
    'scored by %s, started on %s offense, %s turnovers: %s',
    (scoringTeam, offensiveTeam, turnovers, label, isPositive) => {
      expect(getPointOutcome(scoringTeam, offensiveTeam, turnovers)).toEqual({ label, isPositive });
    },
  );
});
