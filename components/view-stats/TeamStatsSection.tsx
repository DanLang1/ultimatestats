import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import {
  computeTeamStats,
  computeTimingStats,
  computeTimeOfPossessionStats,
} from '@/lib/basic/teamStatsUtils';
import { GameEvent } from '@/lib/storage';
import { formatDecimal, pluralize } from '@/lib/utils';
import { Fonts } from '@/theme/theme';

import StatRing from './StatRing';
import StatsGrid from './StatsGrid';
import StatsSectionCard from './StatsSectionCard';
import TimeOfPossessionSection from './TimeOfPossessionSection';

// Format milliseconds to "Xm Ys" or just "Xs" for short durations
const formatDuration = (ms: number): string => {
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) {
    return `${seconds}s`;
  }
  return `${minutes}m ${seconds}s`;
};

interface TeamStatsSectionProps {
  events: GameEvent[];
  startingPossession: 'team1' | 'team2' | null;
  gameTo: number;
  autoHalftimeEnabled?: boolean;
  team1Name: string;
  team2Name: string;
  team1Color?: string;
  team2Color?: string;
}

export default function TeamStatsSection({
  events,
  startingPossession,
  gameTo,
  autoHalftimeEnabled = true,
  team1Name,
  team2Name,
  team1Color,
  team2Color,
}: TeamStatsSectionProps) {
  const { palette } = useTheme();
  const { isLandscape, sizeClass } = useLayout();
  const styles = createStyles(isLandscape, sizeClass);

  const stats = computeTeamStats(events, startingPossession, gameTo, autoHalftimeEnabled);
  const timingStats = computeTimingStats(events, startingPossession, gameTo, autoHalftimeEnabled);
  const topStats = computeTimeOfPossessionStats(
    events,
    startingPossession,
    gameTo,
    autoHalftimeEnabled,
  );

  if (events.length === 0) {
    return null;
  }

  const primaryStats = [
    {
      percentage: stats.holdPercentage,
      label: 'Hold',
      sublabel: `${stats.holds}/${stats.holds + stats.timesBroken}`,
      info: `How often you score when starting on offense.

Formula: Holds ÷ completed O-points`,
      infoLabel: 'Hold',
    },
    {
      percentage: stats.breakEfficiency,
      label: 'Break Eff',
      sublabel: `${stats.breaks}/${stats.dPointsWithTurnover}`,
      info: `When you force a turnover, how often do you convert it to a score?

Formula: Breaks ÷ D-Points with Forced Turn`,
      infoLabel: 'Break Efficiency',
    },
    {
      percentage: stats.dEfficiency,
      label: 'D-Eff',
      sublabel: `${stats.breaks}/${stats.breaks + stats.oppHolds}`,
      info: `How often you score when starting on defense.

Formula: Breaks ÷ completed D-points`,
      infoLabel: 'Defensive Efficiency',
    },
    {
      percentage: stats.conversionRate,
      label: 'Conversion',
      sublabel: `${stats.holds + stats.breaks}/${stats.offensivePoints + stats.opponentTurnovers}`,
      info: `How often you score when you have the disc.

Formula: Goals ÷ Possessions

Possessions = O-Points + Opponent Turnovers`,
      infoLabel: 'Conversion Rate',
    },
  ];

  const secondaryStats = [
    { label: pluralize(stats.cleanHolds, 'Clean Hold', 'Clean Holds'), value: stats.cleanHolds },
    { label: pluralize(stats.dirtyHolds, 'Dirty Hold', 'Dirty Holds'), value: stats.dirtyHolds },
    { label: pluralize(stats.breaks, 'Break', 'Breaks'), value: stats.breaks },
    {
      label: pluralize(stats.timesBroken, 'Time Broken', 'Times Broken'),
      value: stats.timesBroken,
    },
  ];

  const gameFlowStats = [
    { label: 'Run', value: stats.longestScoringRun, sublabel: 'Longest' },
    { label: 'Turns/Pt', value: formatDecimal(stats.turnoversPerPoint) },
    { label: 'Turns/O-Pt', value: formatDecimal(stats.turnoversPerOPoint) },
  ];

  const efficiencyStats = [
    { label: 'Blk/D-Pt', value: formatDecimal(stats.blocksPerDPoint) },
    {
      label: pluralize(stats.totalTurnovers, 'Turnover', 'Turnovers'),
      value: stats.totalTurnovers,
    },
    { label: pluralize(stats.totalBlocks, 'Block', 'Blocks'), value: stats.totalBlocks },
  ];

  return (
    <StatsSectionCard title="TEAM PERFORMANCE" testID="basic-team-stats-card">
      <View style={styles.ringRow}>
        {primaryStats.map((stat, index) => (
          <View key={index} style={styles.ringWrapper}>
            <StatRing
              percentage={stat.percentage}
              label={stat.label}
              sublabel={stat.sublabel}
              info={stat.info}
              infoLabel={stat.infoLabel}
            />
          </View>
        ))}
      </View>

      <StatsGrid stats={secondaryStats} columns={isLandscape ? 4 : 2} variant="summary" />

      <View style={styles.subsection}>
        <ThemedText style={[styles.subsectionTitle, { color: palette.textMuted }]}>
          GAME FLOW
        </ThemedText>
        <StatsGrid stats={gameFlowStats} columns={3} variant="summary" />
      </View>

      <View style={styles.subsection}>
        <ThemedText style={[styles.subsectionTitle, { color: palette.textMuted }]}>
          EFFICIENCY
        </ThemedText>
        <StatsGrid stats={efficiencyStats} columns={isLandscape ? 4 : 2} variant="summary" />
      </View>

      {timingStats.hasTimingData && (
        <View style={styles.subsection}>
          <ThemedText style={[styles.subsectionTitle, { color: palette.textMuted }]}>
            POINT LENGTH
          </ThemedText>
          <StatsGrid
            stats={[
              { label: 'Avg Pt', value: formatDuration(timingStats.avgPointDurationMs) },
              { label: 'Avg O-Pt', value: formatDuration(timingStats.avgOPointDurationMs) },
              { label: 'Avg D-Pt', value: formatDuration(timingStats.avgDPointDurationMs) },
              { label: 'Longest', value: formatDuration(timingStats.longestPointDurationMs) },
              { label: 'Shortest', value: formatDuration(timingStats.shortestPointDurationMs) },
            ]}
            columns={isLandscape ? 5 : 3}
            variant="summary"
          />
        </View>
      )}

      <TimeOfPossessionSection
        topStats={topStats}
        team1Name={team1Name}
        team2Name={team2Name}
        team1Color={team1Color}
        team2Color={team2Color}
      />
    </StatsSectionCard>
  );
}

function createStyles(isLandscape: boolean, sizeClass: SizeClass) {
  return StyleSheet.create({
    ringRow: {
      flexDirection: 'row',
      justifyContent: isLandscape ? 'space-around' : 'center',
      marginBottom: 20,
      flexWrap: isLandscape ? 'nowrap' : 'wrap',
      rowGap: 16,
    },
    ringWrapper: {
      width: isLandscape ? undefined : '50%',
      alignItems: 'center',
    },
    subsection: {
      marginTop: 14,
      paddingTop: 14,
    },
    subsectionTitle: {
      fontSize: scaleBySizeClass(13, sizeClass),
      fontFamily: Fonts.bold,
      letterSpacing: 0.5,
      marginBottom: 8,
    },
  });
}
