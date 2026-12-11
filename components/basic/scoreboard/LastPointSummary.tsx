import { StyleSheet, View } from 'react-native';

import { BetweenPointsRowLabel } from '@/components/basic/scoreboard/BetweenPointsRowLabel';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { getPointOutcome } from '@/lib/basic/pointOutcomeUtils';
import { computePointByPointEvents, PointEvents } from '@/lib/basic/timelineUtils';
import { formatPointDuration } from '@/lib/durationFormatUtils';
import { getPlayerName, OTHER_TEAM_ID, UNKNOWN_PLAYER_ID } from '@/lib/playerUtils';
import { Player } from '@/lib/storage';
import { useTrackedGameStore } from '@/store/basic/gameStore';
import { useCurrentTeam } from '@/store/teamStore';
import { Fonts } from '@/theme/theme';

/** The Last row for the completed point: outcome, duration, and who scored; a hint before point 1. */
export function LastPointSummary({ firstPointHint }: { firstPointHint: string }) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const { roster } = useCurrentTeam();
  const { events, startingPossession, gameTo, autoHalftimeEnabled, pointStartTimestamps } =
    useTrackedGameStore();

  const lastPoint = computePointByPointEvents(
    events,
    startingPossession,
    gameTo,
    pointStartTimestamps,
    null,
    autoHalftimeEnabled,
  ).findLast((point) => !point.isInProgress);

  if (!lastPoint) {
    return (
      <ThemedText style={[styles.line, { color: palette.textMuted }]} numberOfLines={2}>
        {firstPointHint}
      </ThemedText>
    );
  }

  const ourTurnovers = lastPoint.turnovers.filter((turnover) => turnover.team === 'team1').length;
  const pointOutcome = getPointOutcome(
    lastPoint.scoringTeam,
    lastPoint.offensiveTeam,
    ourTurnovers,
  );
  const outcomeColor = pointOutcome.isPositive ? palette.success : palette.danger;

  const details: string[] = [];
  if (lastPoint.pointDurationMs != null) {
    details.push(formatPointDuration(lastPoint.pointDurationMs));
  }
  const goalCredit = getGoalCredit(lastPoint, roster);
  if (goalCredit !== null) {
    details.push(goalCredit);
  }
  const detailsText = details.map((detail) => ` · ${detail}`).join('');

  return (
    <View style={styles.row}>
      <BetweenPointsRowLabel label="Last" />
      <ThemedText
        testID="between-points-last-point"
        style={[styles.line, styles.summary, { color: palette.textMuted }]}
        numberOfLines={2}>
        <ThemedText style={[styles.line, styles.outcome, { color: outcomeColor }]}>
          {pointOutcome.label}
        </ThemedText>
        {detailsText}
      </ThemedText>
    </View>
  );
}

/** Who scored our goal, e.g. "Blair → Alex"; null when no scorer was recorded. */
function getGoalCredit(point: PointEvents, roster: Player[]): string | null {
  const scorer = getRecordedPlayerName(point.goalPlayerId, roster);
  if (scorer === null) return null;

  if (point.assistPlayerId === OTHER_TEAM_ID) return `${scorer} (Callahan)`;

  const assister = getRecordedPlayerName(point.assistPlayerId, roster);
  return assister === null ? `${scorer} goal` : `${assister} → ${scorer}`;
}

function getRecordedPlayerName(playerId: string | null, roster: Player[]): string | null {
  if (playerId === UNKNOWN_PLAYER_ID) return null;
  return getPlayerName(roster, playerId);
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'baseline',
    },
    summary: {
      flex: 1,
    },
    line: {
      fontSize: scaleBySizeClass(14, sizeClass),
      fontFamily: Fonts.regular,
      fontVariant: ['tabular-nums'],
    },
    outcome: {
      fontFamily: Fonts.bold,
    },
  });
}
