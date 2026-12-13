import DashboardIdleHero from '@/components/dashboard/DashboardIdleHero';
import DashboardLiveHero from '@/components/dashboard/DashboardLiveHero';
import DashboardUpdateRequiredHero from '@/components/dashboard/DashboardUpdateRequiredHero';
import { type ActiveGameSession, resumeGameSession } from '@/hooks/useActiveGameSession';
import { useRemoteVersionCheck } from '@/hooks/useRemoteVersionCheck';
import { openStoreListing } from '@/lib/remoteVersionUtils';

interface DashboardHeroProps {
  activeSession: ActiveGameSession;
  teamName: string;
  rosterCount: number;
  onStartGame: () => void;
}

/**
 * The dashboard's one primary card. A live game always wins, so a required update never
 * interrupts it; between games the update replaces Start game.
 */
export default function DashboardHero({
  activeSession,
  teamName,
  rosterCount,
  onStartGame,
}: DashboardHeroProps) {
  const { isUpdateRequired } = useRemoteVersionCheck();
  const hasLiveGame = activeSession.kind !== 'none';

  if (hasLiveGame) {
    return <DashboardLiveHero onResume={() => resumeGameSession(activeSession)} />;
  }
  if (isUpdateRequired) {
    return <DashboardUpdateRequiredHero onUpdate={openStoreListing} />;
  }
  return (
    <DashboardIdleHero teamName={teamName} rosterCount={rosterCount} onStartGame={onStartGame} />
  );
}
