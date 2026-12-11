import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BetweenPointsPanel } from '@/components/basic/scoreboard/BetweenPointsPanel';
import {
  ActionBarAction,
  ScoreboardActionBar,
} from '@/components/basic/scoreboard/ScoreboardActionBar';
import SettingsBar, { SETTINGS_BAR_MIN_HEIGHT } from '@/components/basic/scoreboard/SettingsBar';
import TeamScoreSection from '@/components/basic/scoreboard/TeamScoreSection';
import { TimeoutIndicator } from '@/components/basic/scoreboard/TimeoutDots';
import { TimeoutPanel } from '@/components/basic/scoreboard/TimeoutPanel';
import { StatEntryOverlay } from '@/components/basic/stat-entry/StatEntryOverlay';
import { TurnoverEntryOverlay } from '@/components/basic/turnover-entry/TurnoverEntryOverlay';
import { ThemedView } from '@/components/ThemedView';
import EventToast from '@/components/toast/EventToast';
import { EventIconInfo, useEventToast } from '@/components/toast/hooks/useEventToast';
import { useFinishBasicGame } from '@/hooks/basic/useFinishBasicGame';
import { usePrimaryActionNudge } from '@/hooks/basic/usePrimaryActionNudge';
import { useTimeoutTimer } from '@/hooks/basic/useTimeoutTimer';
import { getSizeClassValue, scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { getGameClockSecondsLeft } from '@/lib/basic/gameClockUtils';
import { checkGameOver } from '@/lib/basic/gameUtils';
import { TurnoverType } from '@/lib/basic/types';
import { getContrastingTextColor } from '@/lib/colorUtils';
import {
  selectIsBetweenPoints,
  selectIsDecidedBetweenPoints,
  selectIsOnHalftimeBreak,
  selectNextPointLineStatus,
  useGameStore,
  useTrackedGameStore,
} from '@/store/basic/gameStore';
import { useTrackedSettingsStore } from '@/store/settingsStore';
import { useCurrentTeam } from '@/store/teamStore';

export default function LiveScoreboard() {
  const layout = useLayout();
  const styles = createStyles(layout.isLandscape, layout.sizeClass);
  const insets = useSafeAreaInsets();
  const homeIconSize = scaleBySizeClass(30, layout.sizeClass);
  const homeHitSlop = getSizeClassValue({ small: 16, medium: 18, large: 20 }, layout.sizeClass);
  const portraitAspectRatio = layout.width > 0 ? layout.height / layout.width : 0;
  const isCompactVertical = !layout.isLandscape && portraitAspectRatio < 1.75;
  const topSafeInset = layout.isLandscape ? 0 : Math.max(12, Math.round(insets.top * 0.35));
  const bottomSafeInset = layout.isLandscape ? 0 : Math.max(12, Math.round(insets.bottom * 0.35));
  const centerBarClearance = layout.isLandscape
    ? 0
    : scaleBySizeClass(isCompactVertical ? 14 : 20, layout.sizeClass);

  const currentTeam = useCurrentTeam();
  const {
    team2Name,
    team1Score,
    team2Score,
    team1Timeouts,
    team2Timeouts,
    team1Floater,
    team2Floater,
    floaterEnabled,
    incrementScore,
    toggleTimeout,
    undoLastAction,
    statTrackingEnabled,
    possession,
    triggerTurnover,
    addTurnoverEvent,
    currentGameStatus,
    startPoint,
    clearHalftimeBreak,
    pendingTimeoutModal,
    eventToastSignal,
    clearEventToastSignal,
  } = useTrackedGameStore();
  const isBetweenPoints = useGameStore(selectIsBetweenPoints);
  const hasReachedGameTotal = useGameStore(selectIsDecidedBetweenPoints);
  const isOnHalftimeBreak = useGameStore(selectIsOnHalftimeBreak);
  const nextPointLineStatus = useGameStore(selectNextPointLineStatus);
  const finishGame = useFinishBasicGame();
  const [isFinishingGame, setIsFinishingGame] = useState(false);
  const { lineCallingEnabled, team1Color, team2Color } = useTrackedSettingsStore();
  const [pendingTurnoverType, setPendingTurnoverType] = useState<TurnoverType | null>(null);

  const { handleContinue: endTimeout } = useTimeoutTimer();
  const { nudgePrimaryAction, primaryActionNudgeStyle } = usePrimaryActionNudge();
  const floatingEditIconColor = getContrastingTextColor(
    layout.isLandscape ? team2Color : team1Color,
  );
  const roster = currentTeam.roster;
  const { toast, toastInstanceId, showToast } = useEventToast({
    roster,
    team2Name,
    eventToastSignal,
    clearEventToastSignal,
  });

  const team1Name = currentTeam.name;

  const undo = () => {
    undoLastAction();
  };

  const possessionTrackingEnabled = statTrackingEnabled;

  const team1Combined: TimeoutIndicator[] = [
    ...team1Timeouts.map((active) => ({ active, isFloater: false })),
    ...(floaterEnabled
      ? [
          {
            active: team1Floater,
            isFloater: true,
            disabled: team1Timeouts.some((active) => active),
          },
        ]
      : []),
  ];

  const team2Combined: TimeoutIndicator[] = [
    ...team2Timeouts.map((active) => ({ active, isFloater: false })),
    ...(floaterEnabled
      ? [
          {
            active: team2Floater,
            isFloater: true,
            disabled: team2Timeouts.some((active) => active),
          },
        ]
      : []),
  ];

  // Starting the point is the pull, so it also ends a timeout taken between points and the
  // halftime break. A score-only game has no point to start: its halves just score again.
  const handleStartPoint = () => {
    if (pendingTimeoutModal) {
      endTimeout();
    }

    if (isOnHalftimeBreak) {
      clearHalftimeBreak();
    }

    if (statTrackingEnabled) {
      startPoint();
    }
  };

  // A stat-tracking game stays on the scoreboard while it saves; the route then redirects the
  // finished game to Game Complete.
  const finishStatTrackingGame = async () => {
    setIsFinishingGame(true);
    await finishGame(undefined, () => void finishStatTrackingGame());
    setIsFinishingGame(false);
  };

  const isGameOverNow = () => {
    const state = useGameStore.getState();
    return checkGameOver({
      team1Score: state.team1Score,
      team2Score: state.team2Score,
      gameTo: state.gameTo,
      gameClockSecondsLeft: getGameClockSecondsLeft(state, Date.now()),
    });
  };

  const handleOurGoalRecorded = () => {
    if (isGameOverNow()) void finishStatTrackingGame();
  };

  const handleIncrement = async (isTeam1: boolean) => {
    const { didIncrement } = incrementScore(isTeam1);

    if (!didIncrement) return;

    if (statTrackingEnabled && isTeam1) {
      return;
    }

    if (isGameOverNow()) {
      if (statTrackingEnabled) {
        await finishStatTrackingGame();
      } else {
        await finishGame(() => router.push('/game-complete'));
      }
    }
  };

  const handleActionBarAction = (action: ActionBarAction) => {
    triggerTurnover();

    if (action.type === 'oppBlock') {
      addTurnoverEvent({ team: 'team2', subtype: 'block', playerId: null });
      return;
    }

    if (action.type === 'turn') {
      addTurnoverEvent({ team: 'team2', subtype: 'throwaway', playerId: null });
      return;
    }

    const typeMap: Record<string, TurnoverType> = {
      drop: 'drop',
      throwaway: 'throwaway',
      block: 'block',
      fiftyfifty: 'fiftyfifty',
    };

    setPendingTurnoverType(typeMap[action.type]);
  };

  // A finished game keeps the panel while it saves. Finish game is the way out when the game
  // total is reached but the game is unsaved: after a failed save, or reopening the app on one.
  const isGameOver = hasReachedGameTotal || isFinishingGame;
  const isHalftime = isOnHalftimeBreak && !isGameOver;
  const showBetweenPointsPanel = isBetweenPoints || isGameOver || isHalftime;

  // A timeout taken between points shows on the between-points panel; one taken during a point
  // gets its own panel, in place of the action bar.
  const showTimeoutPanel = pendingTimeoutModal && !showBetweenPointsPanel;
  const hasDockedPanel = showBetweenPointsPanel || showTimeoutPanel;

  // While a panel is docked a tap on a team half scores nothing, so it points at the panel instead.
  const handleBlockedScoreTap = () => {
    const needsLine = statTrackingEnabled && lineCallingEnabled && nextPointLineStatus === 'needed';
    let message = 'Start the point first';
    let icon: EventIconInfo = { name: 'play' };
    if (isGameOver) {
      message = 'Finish the game first';
      icon = { name: 'flag-checkered' };
    } else if (needsLine) {
      message = 'Set the line first';
      icon = { name: 'account-group' };
    } else if (isHalftime) {
      message = 'Start the 2nd half first';
    } else if (showTimeoutPanel) {
      message = 'End the timeout first';
      icon = { name: 'timer-sand' };
    }

    nudgePrimaryAction();
    showToast({ message, tone: 'neutral', icon });
    AccessibilityInfo.announceForAccessibility(message);
  };

  const showEditLineButton =
    lineCallingEnabled && currentGameStatus !== 'finished' && !showBetweenPointsPanel;
  const showActionBar = statTrackingEnabled && !hasDockedPanel;
  // A timeout cannot be taken once the game is over, during the halftime break, or while another
  // timeout is still running. TimeoutDots disables used timeouts and a blocked floater itself.
  const canTakeTimeout = !isGameOver && !isHalftime && !pendingTimeoutModal;
  const onTimeoutUse = canTakeTimeout ? toggleTimeout : undefined;
  const onBlockedScoreTap = hasDockedPanel ? handleBlockedScoreTap : undefined;
  // In landscape the settings bar lies across the top of both halves. The panel makes the halves
  // shorter, so their centered content has to start below the bar to keep the timeouts clear.
  const landscapeBarClearance =
    layout.isLandscape && hasDockedPanel
      ? getSizeClassValue(SETTINGS_BAR_MIN_HEIGHT, layout.sizeClass)
      : 0;
  // The panel sits under team 2's half, so the half no longer borders the screen edge.
  const team2BottomInset = hasDockedPanel ? 0 : bottomSafeInset;

  return (
    <ThemedView style={styles.container}>
      {/* The settings bar sits on the seam between the halves, so they share a wrapper. */}
      <View style={styles.scoreboard}>
        <TeamScoreSection
          teamName={team1Name}
          score={team1Score}
          scoreTestID="scoreboard-team1-score"
          onIncrement={() => handleIncrement(true)}
          onBlockedTap={onBlockedScoreTap}
          textColor={getContrastingTextColor(team1Color)}
          backgroundColor={team1Color}
          isCompactVertical={isCompactVertical}
          contentInsetTop={topSafeInset + landscapeBarClearance}
          contentInsetBottom={centerBarClearance}
          timeouts={team1Combined}
          onTimeoutUse={onTimeoutUse && ((index) => onTimeoutUse(true, index))}
          hasPossession={possessionTrackingEnabled ? possession === 'team1' : undefined}
        />

        <View style={styles.timerBarContainer}>
          <SettingsBar onUndo={undo} isUndoDisabled={isFinishingGame} />
        </View>

        <Pressable
          onPress={() => router.push('/dashboard')}
          testID="scoreboard-home-button"
          hitSlop={homeHitSlop}
          style={styles.floatingHomeButton}>
          <MaterialCommunityIcons
            name="home"
            size={homeIconSize}
            color={getContrastingTextColor(team1Color)}
          />
        </Pressable>

        {showEditLineButton && (
          <Pressable
            onPress={() => router.push({ pathname: '/line-editor', params: { mode: 'edit-line' } })}
            accessibilityLabel="Edit current line"
            accessibilityRole="button"
            testID="scoreboard-edit-line"
            hitSlop={homeHitSlop}
            style={styles.floatingEditLineButton}>
            <MaterialCommunityIcons
              name="account-switch"
              size={homeIconSize}
              color={floatingEditIconColor}
            />
          </Pressable>
        )}

        <TeamScoreSection
          teamName={team2Name}
          score={team2Score}
          scoreTestID="scoreboard-team2-score"
          onIncrement={() => handleIncrement(false)}
          onBlockedTap={onBlockedScoreTap}
          textColor={getContrastingTextColor(team2Color)}
          backgroundColor={team2Color}
          isCompactVertical={isCompactVertical}
          contentInsetTop={centerBarClearance + landscapeBarClearance}
          contentInsetBottom={team2BottomInset}
          timeouts={team2Combined}
          onTimeoutUse={onTimeoutUse && ((index) => onTimeoutUse(false, index))}
          hasPossession={possessionTrackingEnabled ? possession === 'team2' : undefined}
        />
      </View>

      {showBetweenPointsPanel && (
        <BetweenPointsPanel
          isGameOver={isGameOver}
          isFinishingGame={isFinishingGame}
          isHalftime={isHalftime}
          primaryActionNudgeStyle={primaryActionNudgeStyle}
          onPrimaryPress={isGameOver ? finishStatTrackingGame : handleStartPoint}
          onOpenLineEditor={() => router.push('/line-editor')}
          onEndTimeout={endTimeout}
        />
      )}

      {showTimeoutPanel && (
        <TimeoutPanel primaryActionNudgeStyle={primaryActionNudgeStyle} onEndTimeout={endTimeout} />
      )}

      {showActionBar && (
        <ScoreboardActionBar possession={possession} onAction={handleActionBarAction} />
      )}

      <EventToast toast={toast} toastInstanceId={toastInstanceId} />

      {!showBetweenPointsPanel && <StatEntryOverlay onGoalRecorded={handleOurGoalRecorded} />}

      {pendingTurnoverType && !showBetweenPointsPanel && (
        <TurnoverEntryOverlay
          preselectedType={pendingTurnoverType}
          onDismiss={() => setPendingTurnoverType(null)}
        />
      )}
    </ThemedView>
  );
}

function createStyles(isLandscape: boolean, sizeClass: SizeClass) {
  const timerBarTranslateY = getSizeClassValue({ small: -28, medium: -32, large: -36 }, sizeClass);

  return StyleSheet.create({
    container: {
      flex: 1,
    },
    scoreboard: {
      flex: 1,
      flexDirection: isLandscape ? 'row' : 'column',
    },
    timerBarContainer: {
      position: 'absolute',
      top: isLandscape ? 0 : '50%',
      left: 0,
      right: 0,
      ...(isLandscape ? {} : { transform: [{ translateY: timerBarTranslateY }] }),
      alignItems: 'center',
      zIndex: 100,
    },
    floatingHomeButton: {
      position: 'absolute',
      top: 12,
      left: 12,
      padding: 12,
      zIndex: 200,
    },
    floatingEditLineButton: {
      position: 'absolute',
      top: 12,
      right: 12,
      padding: 12,
      zIndex: 200,
    },
  });
}
