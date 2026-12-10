import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { LastPointSummary } from '@/components/basic/scoreboard/LastPointSummary';
import { PendingTimeoutHeader } from '@/components/basic/scoreboard/PendingTimeoutHeader';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { useGameStore } from '@/store/basic/gameStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useCurrentTeam } from '@/store/teamStore';
import { Fonts } from '@/theme/theme';

interface BetweenPointsPanelProps {
  /** The game is saving, or has reached its total and is waiting to be finished. */
  isGameOver: boolean;
  isFinishingGame: boolean;
  /** Start point, or Finish game once the game is over. */
  onPrimaryPress: () => void;
  onEndTimeout: () => void;
  /** Set line, and Edit line once the next point's line is settled. */
  onOpenLineEditor: () => void;
}

/**
 * Docked under the scoreboard while a stat-tracking game is between points: the next point, the
 * last point, a pending timeout, and Start point (Finish game once the game is decided). With line
 * calling on, Set line takes Start point's place until the next point's line is set or skipped.
 */
export function BetweenPointsPanel({
  isGameOver,
  isFinishingGame,
  onPrimaryPress,
  onEndTimeout,
  onOpenLineEditor,
}: BetweenPointsPanelProps) {
  const { palette } = useTheme();
  const { isLandscape, sizeClass } = useLayout();
  const styles = createStyles(isLandscape, sizeClass);
  const currentTeam = useCurrentTeam();
  const {
    currentPoint,
    possession,
    pendingTimeoutModal,
    events,
    team2Name,
    pointLines,
    lineSkippedForNextPoint,
  } = useGameStore();
  const { lineCallingEnabled } = useSettingsStore();

  const isTimeoutPending = pendingTimeoutModal && !isGameOver;

  let pendingTimeoutTeamName: string | null = null;
  if (isTimeoutPending) {
    const lastEvent = events.at(-1);
    if (lastEvent?.type !== 'timeout') {
      throw new Error('A pending timeout must be the last event between points.');
    }
    pendingTimeoutTeamName = lastEvent.team === 'team1' ? currentTeam.name : team2Name;
  }

  const weReceive = possession === 'team1';
  const pullRole = weReceive ? 'We receive' : 'We pull';
  const nextPointContext = `${weReceive ? 'O' : 'D'} point · ${pullRole}`;

  const showsLineControls = lineCallingEnabled && !isGameOver;
  const nextPointLine = pointLines.find(
    (record) => record.pointNumber === currentPoint && !record.isSubstitution,
  );
  const isLineSettled = nextPointLine !== undefined || lineSkippedForNextPoint;
  const needsLine = showsLineControls && !isLineSettled;
  const showsEditLine = showsLineControls && isLineSettled;
  const firstPointHint = needsLine
    ? 'Set the line, then Start point at the pull to time the point.'
    : 'Tap Start point at the pull to time the point.';
  const editLineLabel = nextPointLine ? 'Edit line' : 'Set line';

  let primaryLabel = 'Start point';
  let primaryTestID = 'between-points-start';
  let primaryIcon: 'play' | 'account-group' | 'flag-checkered' = 'play';
  let handlePrimaryPress = onPrimaryPress;
  if (isGameOver) {
    primaryLabel = isFinishingGame ? 'Saving…' : 'Finish game';
    primaryTestID = 'between-points-finish';
    primaryIcon = 'flag-checkered';
  } else if (needsLine) {
    primaryLabel = 'Set line';
    primaryTestID = 'between-points-set-line';
    primaryIcon = 'account-group';
    handlePrimaryPress = onOpenLineEditor;
  }
  const primaryContentColor = isFinishingGame ? palette.textMuted : palette.textOnAccent;
  const hasSecondaryAction = pendingTimeoutTeamName !== null;

  return (
    <View
      key={isLandscape ? 'landscape' : 'portrait'}
      testID="between-points-page"
      style={[
        styles.panel,
        { backgroundColor: palette.statsCardBg, borderTopColor: palette.overlay10 },
      ]}>
      <View style={styles.info}>
        {pendingTimeoutTeamName !== null ? (
          <PendingTimeoutHeader teamName={pendingTimeoutTeamName} />
        ) : (
          <View style={styles.headerRow}>
            <ThemedText style={[styles.title, { color: palette.textInverse }]}>
              {isGameOver ? 'Game over' : `Point ${currentPoint}`}
            </ThemedText>
            {!isGameOver && (
              <View style={[styles.rolePill, { backgroundColor: palette.overlay08 }]}>
                <ThemedText
                  style={[styles.rolePillText, { color: palette.textInverse }]}
                  numberOfLines={1}>
                  {nextPointContext}
                </ThemedText>
              </View>
            )}
          </View>
        )}

        <View style={styles.secondaryRow}>
          <View style={styles.secondaryContent}>
            {pendingTimeoutTeamName !== null ? (
              <ThemedText
                style={[styles.secondaryLine, { color: palette.textMuted }]}
                numberOfLines={1}>
                Next: point {currentPoint} · {pullRole}
              </ThemedText>
            ) : (
              <LastPointSummary firstPointHint={firstPointHint} />
            )}
          </View>
          {showsEditLine && (
            <Pressable
              testID="between-points-edit-line"
              onPress={onOpenLineEditor}
              accessibilityRole="button"
              accessibilityLabel={editLineLabel}
              hitSlop={scaleBySizeClass(8, sizeClass)}
              style={({ pressed }) => [
                styles.rolePill,
                { backgroundColor: palette.overlay08 },
                pressed && styles.pressed,
              ]}>
              <ThemedText
                style={[styles.rolePillText, { color: palette.textInverse }]}
                numberOfLines={1}>
                {editLineLabel}
              </ThemedText>
            </Pressable>
          )}
        </View>
      </View>

      <View style={styles.actions}>
        {hasSecondaryAction && (
          <Pressable
            testID="between-points-end-timeout"
            onPress={onEndTimeout}
            accessibilityRole="button"
            accessibilityLabel="End timeout"
            style={({ pressed }) => [
              styles.button,
              styles.secondaryButton,
              { backgroundColor: palette.overlay08 },
              pressed && styles.pressed,
            ]}>
            <ThemedText
              style={[styles.buttonText, { color: palette.textInverse }]}
              numberOfLines={1}>
              End timeout
            </ThemedText>
          </Pressable>
        )}
        <Pressable
          testID={primaryTestID}
          accessibilityRole="button"
          accessibilityLabel={primaryLabel}
          disabled={isFinishingGame}
          onPress={handlePrimaryPress}
          style={({ pressed }) => [
            styles.button,
            hasSecondaryAction ? styles.primaryPairedButton : styles.primaryButton,
            { backgroundColor: isFinishingGame ? palette.overlay10 : palette.accent },
            pressed && styles.pressed,
          ]}>
          {isFinishingGame ? (
            <ActivityIndicator size="small" color={primaryContentColor} />
          ) : (
            <MaterialCommunityIcons
              name={primaryIcon}
              size={scaleBySizeClass(24, sizeClass)}
              color={primaryContentColor}
            />
          )}
          <ThemedText style={[styles.buttonText, { color: primaryContentColor }]} numberOfLines={1}>
            {primaryLabel}
          </ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

function createStyles(isLandscape: boolean, sizeClass: SizeClass) {
  const padding = scaleBySizeClass(isLandscape ? 12 : 18, sizeClass);
  const horizontalPadding = scaleBySizeClass(16, sizeClass);

  return StyleSheet.create({
    // Portrait stacks the text over the buttons; landscape puts them in one row to stay short.
    panel: {
      flexDirection: isLandscape ? 'row' : 'column',
      alignItems: isLandscape ? 'center' : 'stretch',
      gap: scaleBySizeClass(14, sizeClass),
      borderTopWidth: StyleSheet.hairlineWidth,
      // The (main) layout already insets the screen for the safe area.
      paddingVertical: padding,
      paddingHorizontal: horizontalPadding,
    },
    info: {
      flexGrow: 1,
      flexShrink: 1,
      minWidth: 0,
      justifyContent: 'center',
      gap: scaleBySizeClass(6, sizeClass),
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: scaleBySizeClass(10, sizeClass),
    },
    title: {
      fontSize: scaleBySizeClass(22, sizeClass),
      fontFamily: Fonts.bold,
      fontVariant: ['tabular-nums'],
    },
    rolePill: {
      paddingHorizontal: scaleBySizeClass(10, sizeClass),
      paddingVertical: scaleBySizeClass(4, sizeClass),
      borderRadius: scaleBySizeClass(10, sizeClass),
      borderCurve: 'continuous',
    },
    rolePillText: {
      fontSize: scaleBySizeClass(13, sizeClass),
      fontFamily: Fonts.semiBold,
    },
    secondaryLine: {
      flexShrink: 1,
      fontSize: scaleBySizeClass(14, sizeClass),
      fontFamily: Fonts.regular,
      fontVariant: ['tabular-nums'],
    },
    secondaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleBySizeClass(10, sizeClass),
    },
    secondaryContent: {
      flex: 1,
    },
    actions: {
      flexDirection: 'row',
      gap: scaleBySizeClass(10, sizeClass),
    },
    button: {
      minHeight: scaleBySizeClass(56, sizeClass),
      borderRadius: scaleBySizeClass(16, sizeClass),
      borderCurve: 'continuous',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scaleBySizeClass(8, sizeClass),
      paddingHorizontal: scaleBySizeClass(16, sizeClass),
    },
    primaryButton: {
      flexGrow: 1,
      minWidth: scaleBySizeClass(isLandscape ? 156 : 180, sizeClass),
    },
    // End timeout keeps its full label; the primary button takes the rest of the row.
    primaryPairedButton: isLandscape ? {} : { flex: 1 },
    secondaryButton: { flexShrink: 0 },
    buttonText: {
      fontSize: scaleBySizeClass(18, sizeClass),
      fontFamily: Fonts.bold,
    },
    pressed: {
      opacity: 0.8,
    },
  });
}
