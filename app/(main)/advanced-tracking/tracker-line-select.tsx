import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import type { RecentLine as RecentLineType } from '@/components/advancedTracking/TrackerLineScreen';
import { TrackerLineScreen } from '@/components/advancedTracking/TrackerLineScreen';
import { useLiveRosterParticipants } from '@/hooks/advancedTracking/useLiveRosterParticipants';
import { areBothSidesFullyTracked } from '@/lib/advancedTracking/trackingModeUtils';
import {
  getAdvancedPointLineRecords,
  getAdvancedRecentLines,
  getCurrentPoint,
  getLineReceivingSideId,
  getScrimmageLineSelectionGroups,
  getSideScore,
  getLineSize,
} from '@/lib/advancedTracking/trackingUtils';
import { GenderRatio, getExpectedRatio, getSequenceNumber } from '@/lib/genderRatioUtils';
import { getCurrentPendingNextPointLineSelection } from '@/store/advancedTracking/pendingLineSelection';
import { useTrackedAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';
import { useTrackedSettingsStore } from '@/store/settingsStore';

export default function TrackerLineSelectScreen() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const {
    currentGame: game,
    isHalftimeBreakActive,
    pendingNextPointLineSelection,
    resetCurrentGame,
    savePendingNextPointLineSelection,
  } = useTrackedAdvancedTrackingStore();
  const participants = useLiveRosterParticipants(game?.participants ?? []);
  const [firstSideLineIds, setFirstSideLineIds] = useState<string[] | null>(null);
  const { genderRatioEnabled, firstPointRatio } = useTrackedSettingsStore();
  if (!game) return <Redirect href="/advanced-tracking/tracker" />;

  const point = getCurrentPoint(game);
  const nextPointNumber = game.points.length + 1;
  const nextRatio: GenderRatio | undefined =
    genderRatioEnabled && firstPointRatio != null
      ? getExpectedRatio(nextPointNumber, firstPointRatio)
      : undefined;
  const nextSequenceNumber = nextRatio != null ? getSequenceNumber(nextPointNumber) : undefined;

  const isInitialLine = game.points.length === 0;
  const isPreparingDuringHalftime = mode === 'prepare' && isHalftimeBreakActive;
  const isScrimmage = game.gameType === 'scrimmage';
  const tracksBothSides = areBothSidesFullyTracked(game);
  const oppSide = game.sides.find((side) => side.id !== game.focusSideId);
  const focusScore = getSideScore(game, game.focusSideId);
  const oppScore = oppSide != null ? getSideScore(game, oppSide.id) : 0;
  const receivingSideId = getLineReceivingSideId(game, point);
  const isSelectingSecondSideLine = tracksBothSides && firstSideLineIds != null;
  const selectedSideId = isSelectingSecondSideLine ? oppSide?.id : game.focusSideId;
  const resolvedSelectedSideId = selectedSideId ?? game.focusSideId;
  const selectedSide = game.sides.find((side) => side.id === selectedSideId);
  const pointTypeLabel = receivingSideId === selectedSideId ? 'O-Point' : 'D-Point';
  const lineSelectTitle = tracksBothSides
    ? `${selectedSide?.label ?? 'Side'} Line · ${focusScore}-${oppScore}`
    : `${pointTypeLabel} · ${focusScore}-${oppScore}`;

  const recentLines: RecentLineType[] = getAdvancedRecentLines(game, selectedSideId);
  const pointLines = getAdvancedPointLineRecords(game, selectedSideId);
  const eligibleParticipants = isSelectingSecondSideLine
    ? participants.filter((participant) => !firstSideLineIds.includes(participant.id))
    : participants;
  const { defaultParticipants, otherSideLabels } = getScrimmageLineSelectionGroups(
    game,
    selectedSideId,
    eligibleParticipants,
  );
  const currentPendingSelection = getCurrentPendingNextPointLineSelection(
    game,
    pendingNextPointLineSelection,
  );
  const eligibleParticipantIds = new Set(eligibleParticipants.map((participant) => participant.id));
  const initialSelectedIds = currentPendingSelection
    ? (currentPendingSelection.participantIdsBySide[resolvedSelectedSideId] ?? []).filter(
        (participantId) => eligibleParticipantIds.has(participantId),
      )
    : [];
  let confirmLabel: string | undefined;
  if (isPreparingDuringHalftime) {
    confirmLabel = tracksBothSides && !isSelectingSecondSideLine ? 'CONTINUE' : 'SAVE LINE';
  }
  const handleBack = () => {
    if (isSelectingSecondSideLine) {
      setFirstSideLineIds(null);
      return;
    }

    if (isInitialLine) {
      resetCurrentGame();
      if (isScrimmage) {
        router.dismissTo({
          pathname: '/advanced-tracking/pre-game-confirm',
          params: { gameType: 'scrimmage' },
        });
      } else {
        router.dismissTo('/advanced-tracking/pre-game-confirm');
      }
      return;
    }

    router.dismissTo('/advanced-tracking/tracker');
  };

  return (
    <TrackerLineScreen
      lineSize={getLineSize(game)}
      key={selectedSideId}
      participants={defaultParticipants}
      allParticipants={isScrimmage ? eligibleParticipants : undefined}
      rosterParticipants={participants}
      playerStatusLabels={otherSideLabels}
      title={lineSelectTitle}
      expectedRatio={nextRatio}
      sequenceNumber={nextSequenceNumber}
      onBack={handleBack}
      recentLines={recentLines}
      pointLines={pointLines}
      currentPoint={nextPointNumber}
      initialSelectedIds={initialSelectedIds}
      confirmLabel={confirmLabel}
      onSelectionChange={(ids) => savePendingNextPointLineSelection(resolvedSelectedSideId, ids)}
      onConfirm={(ids) => {
        if (tracksBothSides && !isSelectingSecondSideLine) {
          setFirstSideLineIds([...ids]);
          return;
        }

        if (isPreparingDuringHalftime) {
          router.dismissTo('/advanced-tracking/tracker');
          return;
        }

        router.push('/advanced-tracking/pull-tracking');
      }}
    />
  );
}
