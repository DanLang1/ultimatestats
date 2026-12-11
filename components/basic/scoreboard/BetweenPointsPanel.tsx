import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { ActivityIndicator, Pressable, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, { AnimatedStyle } from 'react-native-reanimated';

import { BetweenPointsRowLabel } from '@/components/basic/scoreboard/BetweenPointsRowLabel';
import { HalftimeHeader } from '@/components/basic/scoreboard/HalftimeHeader';
import { LastPointSummary } from '@/components/basic/scoreboard/LastPointSummary';
import { PendingTimeoutHeader } from '@/components/basic/scoreboard/PendingTimeoutHeader';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { selectNextPointLineStatus, useGameStore } from '@/store/basic/gameStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useCurrentTeam } from '@/store/teamStore';
import { Fonts } from '@/theme/theme';

interface BetweenPointsPanelProps {
  /** The game is saving, or has reached its total and is waiting to be finished. */
  isGameOver: boolean;
  isFinishingGame: boolean;
  isHalftime: boolean;
  /** Pulses the primary button when a tap on a team half scores nothing. */
  primaryActionNudgeStyle: AnimatedStyle<ViewStyle>;
  /** Start point, Start 2nd half at halftime, or Finish game once the game is over. */
  onPrimaryPress: () => void;
  onEndTimeout: () => void;
  /** Set line, and Edit line once the next point's line is settled. */
  onOpenLineEditor: () => void;
}

/**
 * Docked under the scoreboard while a stat-tracking game is between points: a Last row for the
 * last point (a pending timeout or the halftime break takes its place), a Next row for the next
 * point, and Start point (Finish game once the game is decided). With line calling on, Set line
 * takes Start point's place until the next point's line is set or skipped.
 *
 * A score-only game shows it only for the halftime break, without the Next row.
 */
export function BetweenPointsPanel({
  isGameOver,
  isFinishingGame,
  isHalftime,
  primaryActionNudgeStyle,
  onPrimaryPress,
  onEndTimeout,
  onOpenLineEditor,
}: BetweenPointsPanelProps) {
  const { palette } = useTheme();
  const { isLandscape, sizeClass } = useLayout();
  const styles = createStyles(isLandscape, sizeClass);
  const currentTeam = useCurrentTeam();
  const { currentPoint, possession, pendingTimeoutModal, events, team2Name, statTrackingEnabled } =
    useGameStore();
  const nextPointLineStatus = useGameStore(selectNextPointLineStatus);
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

  const showsNextPoint = statTrackingEnabled && !isGameOver;
  const showsLineControls = lineCallingEnabled && showsNextPoint;
  const needsLine = showsLineControls && nextPointLineStatus === 'needed';
  const showsEditLine = showsLineControls && nextPointLineStatus !== 'needed';
  const firstPointHint = needsLine
    ? 'Set the line, then Start point at the pull to time the point.'
    : 'Tap Start point at the pull to time the point.';
  const editLineLabel = nextPointLineStatus === 'set' ? 'Edit line' : 'Set line';

  let primaryLabel = isHalftime ? 'Start 2nd half' : 'Start point';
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

  let topRow = <LastPointSummary firstPointHint={firstPointHint} />;
  if (pendingTimeoutTeamName !== null) {
    topRow = <PendingTimeoutHeader teamName={pendingTimeoutTeamName} />;
  } else if (isHalftime) {
    topRow = <HalftimeHeader />;
  }

  return (
    <View
      key={isLandscape ? 'landscape' : 'portrait'}
      testID="between-points-page"
      style={[
        styles.panel,
        { backgroundColor: palette.statsCardBg, borderTopColor: palette.overlay10 },
      ]}>
      <View style={styles.info}>
        {topRow}

        {isGameOver && (
          <ThemedText style={[styles.title, { color: palette.textInverse }]}>Game over</ThemedText>
        )}
        {showsNextPoint && (
          <View testID="between-points-next-point" style={styles.nextRow}>
            <BetweenPointsRowLabel label="Next" />
            <View style={styles.nextPoint}>
              <ThemedText style={[styles.title, { color: palette.textInverse }]}>
                Point {currentPoint}
              </ThemedText>
              <View style={[styles.rolePill, { backgroundColor: palette.overlay08 }]}>
                <ThemedText
                  style={[styles.rolePillText, { color: palette.textInverse }]}
                  numberOfLines={1}>
                  {pullRole}
                </ThemedText>
              </View>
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
        )}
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
        <Animated.View
          style={[
            hasSecondaryAction ? styles.primaryPairedButton : styles.primaryButton,
            primaryActionNudgeStyle,
          ]}>
          <Pressable
            testID={primaryTestID}
            accessibilityRole="button"
            accessibilityLabel={primaryLabel}
            disabled={isFinishingGame}
            onPress={handlePrimaryPress}
            style={({ pressed }) => [
              styles.button,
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
            <ThemedText
              style={[styles.buttonText, { color: primaryContentColor }]}
              numberOfLines={1}>
              {primaryLabel}
            </ThemedText>
          </Pressable>
        </Animated.View>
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
    nextRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    nextPoint: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: scaleBySizeClass(10, sizeClass),
    },
    title: {
      fontSize: scaleBySizeClass(20, sizeClass),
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
    // In landscape the buttons sit beside the text and keep their own width; growing there would
    // take the whole row and squeeze the text out.
    primaryButton: {
      flexGrow: isLandscape ? 0 : 1,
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
