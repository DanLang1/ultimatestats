import { BasicEntryOverlay } from '@/components/basic/BasicEntryOverlay';
import { hasItems } from '@/lib/utils';
import { useTrackedGameStore } from '@/store/basic/gameStore';
import { useTrackedSettingsStore } from '@/store/settingsStore';
import { useCurrentTeam, useTrackedTeamStore } from '@/store/teamStore';

import { StatEntryInner } from './StatEntryInner';

interface StatEntryOverlayProps {
  /** Runs once the goal is in the store, so the scoreboard can finish a game it decided. */
  onGoalRecorded: () => void;
}

export function StatEntryOverlay({ onGoalRecorded }: StatEntryOverlayProps) {
  const currentTeam = useCurrentTeam();
  const { addPlayer } = useTrackedTeamStore();
  const { pendingStatEntry, team2Name, addGoalEvent, cancelPendingGoal, currentLine } =
    useTrackedGameStore();
  const { lineCallingEnabled, statEntryOrder } = useTrackedSettingsStore();

  if (!pendingStatEntry) {
    return null;
  }

  const currentLineSet = new Set(currentLine);
  const roster = hasItems(currentLine)
    ? currentTeam.roster.filter((player) => currentLineSet.has(player.id))
    : currentTeam.roster;
  const teamName = pendingStatEntry.team === 'team1' ? currentTeam.name : team2Name;

  const handleComplete = (goalPlayerId: string | null, assistPlayerId: string | null) => {
    addGoalEvent({ goalPlayerId, assistPlayerId });
    onGoalRecorded();
  };

  const handleCancel = () => {
    cancelPendingGoal();
  };

  return (
    <BasicEntryOverlay testID="stat-entry-overlay" onDismiss={handleCancel}>
      <StatEntryInner
        key={`${teamName}-${pendingStatEntry.pointNumber}`}
        teamName={teamName}
        roster={roster}
        onCancel={handleCancel}
        onComplete={handleComplete}
        onAddPlayer={addPlayer}
        entryOrder={statEntryOrder}
        showAddPlayer={!lineCallingEnabled || !hasItems(currentLine)}
      />
    </BasicEntryOverlay>
  );
}
