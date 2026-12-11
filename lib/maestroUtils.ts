import { getDefaultHalftimeTimerState } from '@/lib/advancedTracking/halftimeTimerUtils';
import type { AdvancedGameType, Participant, PlayerRef } from '@/lib/advancedTracking/types';
import {
  DEFAULT_GAME_TO,
  DEFAULT_HARD_CAP_MINS,
  DEFAULT_LINE_SIZE,
  DEFAULT_OTHER_SIDE_TEAM_NAME,
  DEFAULT_TIMEOUTS_PER_HALF,
} from '@/lib/constants';
import {
  getMaestroSeedPlayerId,
  MAESTRO_CREATED_TEAM_PREFIX,
  MAESTRO_SEED_BASIC_GAME_ID,
  MAESTRO_SEED_BASIC_SECOND_GAME_ID,
  MAESTRO_SEED_GAME_ID,
  MAESTRO_SEED_PLAYERS,
  MAESTRO_SCRIMMAGE_BENCH_PLAYERS,
  MAESTRO_SCRIMMAGE_PLAYERS,
  MAESTRO_SEED_TEAM_ID,
} from '@/lib/maestroConstants';
import { OTHER_TEAM_ID } from '@/lib/playerUtils';
import { CURRENT_SCHEMA_VERSION } from '@/lib/storage/types';
import type { GameEvent, PointLineRecord, SavedGame, SavedTeam } from '@/lib/storage/types';
import { useSavedAdvancedGamesStore } from '@/store/advancedTracking/savedGamesStore';
import { useAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';
import { useGameStore } from '@/store/basic/gameStore';
import { useSavedBasicGamesStore } from '@/store/basic/savedGamesStore';
import { useGameSessionStore } from '@/store/gameSessionStore';
import { useLinePresetsStore } from '@/store/linePresetsStore';
import {
  DEFAULT_FMP_COLOR,
  DEFAULT_MMP_COLOR,
  DEFAULT_TEAM1_COLOR,
  DEFAULT_TEAM2_COLOR,
  useSettingsStore,
} from '@/store/settingsStore';
import { useTeamStore } from '@/store/teamStore';
import { useTutorialStore } from '@/store/tutorialStore';

const FOCUS_SIDE_ID = 'focus-side';
const OPP_SIDE_ID = 'opp-side';
const MAESTRO_SEED_TEAM_NAME = 'Zoboomafoo';
const MAESTRO_CAP_SOFT_ACTIVE_ELAPSED_MS = 75 * 60 * 1000;

export type MaestroCapMode = 'both' | 'hard' | 'soft' | 'none' | 'softActive' | 'bothActive';
export type MaestroSeedGameType = AdvancedGameType;
export type MaestroTrackerState = 'awaitingPickup' | 'focusPossession' | 'opponentPossession';

type PersistHydrationApi = {
  hasHydrated: () => boolean;
  onFinishHydration: (callback: () => void) => () => void;
};

function waitForHydration(persist: PersistHydrationApi) {
  if (persist.hasHydrated()) return Promise.resolve();

  return new Promise<void>((resolve) => {
    const unsubscribe = persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
    if (persist.hasHydrated()) {
      unsubscribe();
      resolve();
    }
  });
}

// The seeds read and replace the saved basic games, which load from SQLite after hydration.
function waitForSavedBasicGamesToLoad() {
  if (useSavedBasicGamesStore.getState().savedGamesLoadStatus !== 'loading') {
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    const unsubscribe = useSavedBasicGamesStore.subscribe((state) => {
      if (state.savedGamesLoadStatus === 'loading') return;
      unsubscribe();
      resolve();
    });
  });
}

export async function waitForMaestroStoresToHydrate() {
  await Promise.all([
    waitForHydration(useAdvancedTrackingStore.persist),
    waitForHydration(useGameStore.persist),
    waitForHydration(useGameSessionStore.persist),
    waitForHydration(useLinePresetsStore.persist),
    waitForHydration(useSettingsStore.persist),
    waitForHydration(useTeamStore.persist),
    waitForHydration(useTutorialStore.persist),
  ]);
  await waitForSavedBasicGamesToLoad();
}

function buildSeedTeam(playerNames: string[] = MAESTRO_SEED_PLAYERS): SavedTeam {
  return {
    id: MAESTRO_SEED_TEAM_ID,
    name: MAESTRO_SEED_TEAM_NAME,
    roster: playerNames.map((name) => ({
      id: getMaestroSeedPlayerId(name),
      name,
      isActive: true,
      matchingType: null,
      role: null,
    })),
  };
}

function seedTestTeamWithPlayers(playerNames?: string[]) {
  const team = buildSeedTeam(playerNames);
  setSeedTeam(team);
}

function setSeedTeam(team: SavedTeam) {
  void useTeamStore.getState().setCurrentTeam(team);
}

export function seedTestTeam() {
  seedTestTeamWithPlayers();
}

async function clearAdvancedGames(additionalGameIds: string[] = []) {
  const activeAdvancedGameId = useAdvancedTrackingStore.getState().currentGameId;
  useAdvancedTrackingStore.setState((state) => {
    state.currentGame = null;
    state.currentGameId = null;
    state.undoStack = [];
    state.pendingNextPointLineSelection = null;
    state.isHalftimeBreakActive = false;
    Object.assign(state, getDefaultHalftimeTimerState());
  });

  const gameIdsToDelete = new Set(additionalGameIds);
  if (activeAdvancedGameId != null) {
    gameIdsToDelete.add(activeAdvancedGameId);
  }

  for (const gameId of gameIdsToDelete) {
    await useSavedAdvancedGamesStore.getState().deleteGame(gameId);
  }
}

function resetMaestroSetupState(team: SavedTeam) {
  useSettingsStore.setState({
    mmpColor: DEFAULT_MMP_COLOR,
    fmpColor: DEFAULT_FMP_COLOR,
    genderRatioEnabled: false,
    firstPointRatio: null,
    lineCallingEnabled: false,
    numPlayers: DEFAULT_LINE_SIZE,
    rosterViewMode: 'chips',
    orientationMode: 'portrait',
    hardCapMins: DEFAULT_HARD_CAP_MINS,
    softCapMins: 20,
    otherSideTeamName: DEFAULT_OTHER_SIDE_TEAM_NAME,
    gameTo: DEFAULT_GAME_TO,
    timeoutsPerHalf: DEFAULT_TIMEOUTS_PER_HALF,
    autoHalftimeEnabled: true,
    floaterEnabled: true,
    team1Color: DEFAULT_TEAM1_COLOR,
    team2Color: DEFAULT_TEAM2_COLOR,
    advancedSoftCapAtMins: 70,
    advancedHardCapEnabled: true,
    advancedSoftCapEnabled: true,
    statEntryOrder: 'goal_first',
    linePlayerSortOrder: 'alpha',
  });

  setSeedTeam(team);
  useGameStore.setState((state) => {
    state.autoHalftimeEnabled = true;
    state.floaterEnabled = true;
    state.gameTo = 15;
    state.baseGameTo = 15;
    state.team1Timeouts = [true, true];
    state.team2Timeouts = [true, true];
    state.statTrackingEnabled = true;
    state.pointTimerEnabled = false;
  });

  useLinePresetsStore.setState((state) => {
    state.presets = state.presets.filter((preset) => preset.teamId !== MAESTRO_SEED_TEAM_ID);
  });
  useGameStore.getState().setLineSkippedForNextPoint(false);
}

export async function seedMaestroTeamPrerequisites(
  options: { clearActiveGame?: boolean; gameType?: MaestroSeedGameType } = {},
) {
  const team = buildSeedTeam(
    options.gameType === 'scrimmage' ? MAESTRO_SCRIMMAGE_PLAYERS : undefined,
  );
  resetMaestroSetupState(team);

  if (options.clearActiveGame === true) {
    await clearAdvancedGames();
    useGameStore.getState().resetGame();
    useGameSessionStore.getState().clearActiveGame();
    await clearSeedTeamSavedBasicGames();
  }
  clearMaestroCreatedTeams();

  // Flows that relaunch the app re-enter through `/`, which routes to onboarding until it is
  // seen; completing it here keeps an interrupted onboarding flow from leaking into later flows.
  useTutorialStore.getState().completeAdvancedOnboarding();
  useTutorialStore.getState().closeStatsTutorial();
}

// Basic flows save finished games for the seed team; drop them so each flow starts with the same
// saved-games list instead of accumulating games across runs.
async function clearSeedTeamSavedBasicGames() {
  const seedGameIds = useSavedBasicGamesStore
    .getState()
    .savedGames.filter((game) => game.team1.id === MAESTRO_SEED_TEAM_ID)
    .map((game) => game.id);
  if (seedGameIds.length === 0) return;

  await useGameStore.getState().deleteSavedGames(seedGameIds);
}

// Flows that create teams name them with this prefix so a failed run cannot leak a team into
// later runs; other saved teams on the simulator are left alone. A fresh install's untouched
// default team goes too, so the seed team is the only team, as flows expect.
function clearMaestroCreatedTeams() {
  useTeamStore.setState((state) => {
    state.teams = state.teams.filter((team) => {
      const isCurrentTeam = team.id === state.currentTeamId;
      const isMaestroCreatedTeam = team.name.startsWith(MAESTRO_CREATED_TEAM_PREFIX);
      const isUntouchedDefaultTeam = team.name === 'Team 1' && team.roster.length === 0;
      return isCurrentTeam || (!isMaestroCreatedTeam && !isUntouchedDefaultTeam);
    });
  });
}

function buildSeedBasicSavedGame(team: SavedTeam): SavedGame {
  const playerId = getMaestroSeedPlayerId;
  const startedAt = Date.now() - 60 * 60 * 1000;
  // Point 1: Mike throws it away, Kelly blocks, Joe scores from Jon.
  // Point 2: the opponent scores. Point 3: Molly scores from Rachel to win 2-1.
  const events: GameEvent[] = [
    {
      type: 'turnover',
      team: 'team1',
      subtype: 'throwaway',
      playerId: playerId('Mike'),
      pointNumber: 1,
    },
    {
      type: 'turnover',
      team: 'team1',
      subtype: 'block',
      playerId: playerId('Kelly'),
      pointNumber: 1,
    },
    {
      type: 'goal',
      team: 'team1',
      goalPlayerId: playerId('Joe'),
      assistPlayerId: playerId('Jon'),
      pointNumber: 1,
    },
    { type: 'goal', team: 'team2', goalPlayerId: null, assistPlayerId: null, pointNumber: 2 },
    {
      type: 'goal',
      team: 'team1',
      goalPlayerId: playerId('Molly'),
      assistPlayerId: playerId('Rachel'),
      pointNumber: 3,
    },
  ];
  const lineIds = MAESTRO_SEED_PLAYERS.map(playerId);
  const pointLines: PointLineRecord[] = [1, 2, 3].map((pointNumber) => ({
    pointNumber,
    playerIds: lineIds,
    timestamp: startedAt + pointNumber * 60 * 1000,
  }));

  return {
    id: MAESTRO_SEED_BASIC_GAME_ID,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    createdAt: startedAt,
    team1: team,
    team2Name: 'Rivals',
    team1Score: 2,
    team2Score: 1,
    events: events.map((event) => ({ ...event, gameId: MAESTRO_SEED_BASIC_GAME_ID })),
    autoHalftimeEnabled: false,
    gameTo: 2,
    startingPossession: 'team1',
    pointLines,
  };
}

// An earlier 1-0 win over Hammers: Joe scores from Jon on the only point.
function buildSeedBasicSecondSavedGame(team: SavedTeam): SavedGame {
  const playerId = getMaestroSeedPlayerId;
  const startedAt = Date.now() - 24 * 60 * 60 * 1000;

  return {
    id: MAESTRO_SEED_BASIC_SECOND_GAME_ID,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    createdAt: startedAt,
    team1: team,
    team2Name: 'Hammers',
    team1Score: 1,
    team2Score: 0,
    events: [
      {
        type: 'goal',
        team: 'team1',
        goalPlayerId: playerId('Joe'),
        assistPlayerId: playerId('Jon'),
        pointNumber: 1,
        gameId: MAESTRO_SEED_BASIC_SECOND_GAME_ID,
      },
    ],
    autoHalftimeEnabled: false,
    gameTo: 1,
    startingPossession: 'team1',
    pointLines: [
      {
        pointNumber: 1,
        playerIds: MAESTRO_SEED_PLAYERS.map(playerId),
        timestamp: startedAt + 60 * 1000,
      },
    ],
  };
}

export async function seedMaestroBasicSavedGame() {
  await seedMaestroTeamPrerequisites({ clearActiveGame: true });
  const team = buildSeedTeam();
  await useSavedBasicGamesStore.getState().importGame(buildSeedBasicSavedGame(team));
  return MAESTRO_SEED_BASIC_GAME_ID;
}

// A 1-0 win over Rivals on one point: the opponent blocks us, Kelly blocks back and scores the
// Callahan. Lets flows edit a saved Callahan whose block sits behind an opponent block.
function buildSeedBasicCallahanSavedGame(team: SavedTeam): SavedGame {
  const playerId = getMaestroSeedPlayerId;
  const startedAt = Date.now() - 60 * 60 * 1000;
  const events: GameEvent[] = [
    { type: 'turnover', team: 'team2', subtype: 'block', playerId: null, pointNumber: 1 },
    {
      type: 'turnover',
      team: 'team1',
      subtype: 'block',
      playerId: playerId('Kelly'),
      pointNumber: 1,
    },
    {
      type: 'goal',
      team: 'team1',
      goalPlayerId: playerId('Kelly'),
      assistPlayerId: OTHER_TEAM_ID,
      pointNumber: 1,
    },
  ];

  return {
    id: MAESTRO_SEED_BASIC_GAME_ID,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    createdAt: startedAt,
    team1: team,
    team2Name: 'Rivals',
    team1Score: 1,
    team2Score: 0,
    events: events.map((event) => ({ ...event, gameId: MAESTRO_SEED_BASIC_GAME_ID })),
    autoHalftimeEnabled: false,
    gameTo: 1,
    startingPossession: 'team1',
    pointLines: [
      {
        pointNumber: 1,
        playerIds: MAESTRO_SEED_PLAYERS.map(playerId),
        timestamp: startedAt + 60 * 1000,
      },
    ],
  };
}

export async function seedMaestroBasicSavedCallahanGame() {
  await seedMaestroTeamPrerequisites({ clearActiveGame: true });
  await useSavedBasicGamesStore
    .getState()
    .importGame(buildSeedBasicCallahanSavedGame(buildSeedTeam()));
  return MAESTRO_SEED_BASIC_GAME_ID;
}

export async function seedMaestroBasicSavedGames() {
  await seedMaestroBasicSavedGame();
  // An earlier advanced flow can leave the seed team's advanced game saved; Saved Games lists the
  // whole team, so it would join a Select all and block combining.
  await clearAdvancedGames([MAESTRO_SEED_GAME_ID]);
  await useSavedBasicGamesStore
    .getState()
    .importGame(buildSeedBasicSecondSavedGame(buildSeedTeam()));
}

export async function seedMaestroBasicCancelPendingGoalScenario() {
  await seedMaestroTeamPrerequisites({ clearActiveGame: true });
  useGameSessionStore.getState().setActiveGameType('basic');
  useGameStore.setState((state) => {
    state.team1Score = 0;
    state.team2Score = 0;
    state.team1Timeouts = [false, true];
    state.team2Timeouts = [true, true];
    state.team1Floater = true;
    state.team2Floater = true;
    state.gameHalf = 1;
    state.gameTo = 2;
    state.baseGameTo = 2;
    state.events = [{ type: 'timeout', team: 'team1', index: 0, isFloater: false, pointNumber: 1 }];
    state.pendingStatEntry = null;
    state.possession = 'team1';
    state.startingPossession = 'team1';
    state.currentPoint = 1;
    state.currentGameStatus = 'inProgress';
    state.isHalftimeBreak = false;
    state.pendingTimeoutModal = false;
    state.statTrackingEnabled = true;
    state.currentPointStartTime = Date.now();
    state.pointTimerPausedElapsed = null;
  });
}

export async function seedMaestroOnboardingPrerequisites() {
  const team: SavedTeam = {
    id: MAESTRO_SEED_TEAM_ID,
    name: 'Team 1',
    roster: [],
  };

  await clearAdvancedGames();
  resetMaestroSetupState(team);
  useGameStore.getState().resetGame();
  useTeamStore.setState({ teams: [team], currentTeamId: team.id });
  useGameSessionStore.getState().clearActiveGame();
  useLinePresetsStore.setState({ presets: [] });
  useGameStore.getState().setLineSkippedForNextPoint(false);
  useTutorialStore.setState({
    hasSeenOnboarding: false,
    hasSeenStatsTutorial: false,
    hasSeenAdvancedTutorial: false,
    hasSeenAdvancedVoiceHint: false,
    shouldShowStatsTutorialOnNextGameStart: false,
    hasHydrated: true,
  });
}

function getSeedCapFormat(capMode: MaestroCapMode) {
  if (capMode === 'hard') {
    return {
      softCapEnabled: false,
      hardCapEnabled: true,
    };
  }

  if (capMode === 'soft' || capMode === 'softActive') {
    return {
      softCapEnabled: true,
      hardCapEnabled: false,
    };
  }

  if (capMode === 'none') {
    return {
      softCapEnabled: false,
      hardCapEnabled: false,
    };
  }

  return {
    softCapEnabled: true,
    hardCapEnabled: true,
  };
}

function backdateCurrentPointStartForActiveCap() {
  const game = useAdvancedTrackingStore.getState().currentGame;
  const firstPoint = game?.points[0];
  if (game == null || firstPoint == null) {
    return;
  }

  const startedAt = Date.now() - MAESTRO_CAP_SOFT_ACTIVE_ELAPSED_MS;
  useAdvancedTrackingStore.setState({
    currentGame: {
      ...game,
      updatedAt: Date.now(),
      points: game.points.map((point, index) => {
        if (index !== 0) {
          return point;
        }

        return {
          ...point,
          startedAt,
        };
      }),
    },
  });
}

function getSeedReceivingSideId(trackerState: MaestroTrackerState) {
  if (trackerState === 'opponentPossession') return OPP_SIDE_ID;
  return FOCUS_SIDE_ID;
}

function getSeedPuller(gameType: MaestroSeedGameType, receivingSideId: string): PlayerRef {
  if (receivingSideId === OPP_SIDE_ID) {
    return {
      refType: 'participant',
      participantId: getMaestroSeedPlayerId(MAESTRO_SEED_PLAYERS[0]),
    };
  }

  if (gameType === 'scrimmage') {
    return {
      refType: 'participant',
      participantId: getMaestroSeedPlayerId(MAESTRO_SCRIMMAGE_PLAYERS[7]),
    };
  }

  return { refType: 'untracked' };
}

function seedTrackerState(trackerState: MaestroTrackerState, gameType: MaestroSeedGameType) {
  if (trackerState === 'awaitingPickup') return;

  if (trackerState === 'focusPossession') {
    useAdvancedTrackingStore.getState().recordCaptureIntent({
      kind: 'pickup',
      player: {
        refType: 'participant',
        participantId: getMaestroSeedPlayerId(MAESTRO_SEED_PLAYERS[0]),
      },
    });
    return;
  }

  const opponentPlayer: PlayerRef =
    gameType === 'scrimmage'
      ? {
          refType: 'participant',
          participantId: getMaestroSeedPlayerId(MAESTRO_SCRIMMAGE_PLAYERS[7]),
        }
      : { refType: 'untracked' };
  useAdvancedTrackingStore
    .getState()
    .recordCaptureIntent({ kind: 'pickup', player: opponentPlayer });
}

export async function seedAdvancedTrackerTestGame(
  options: {
    includeBench?: boolean;
    capMode?: MaestroCapMode;
    gameTo?: number;
    gameType?: MaestroSeedGameType;
    rosterView?: 'chips' | 'cards';
    trackerState?: MaestroTrackerState;
  } = {},
) {
  const advancedStore = useAdvancedTrackingStore.getState();
  const gameStore = useGameStore.getState();
  const sessionStore = useGameSessionStore.getState();
  const savedAdvancedGamesStore = useSavedAdvancedGamesStore.getState();
  const capMode = options.capMode ?? 'both';
  const gameTo = options.gameTo ?? 15;
  const gameType = options.gameType ?? 'game';
  const trackerState = options.trackerState ?? 'awaitingPickup';
  const isScrimmage = gameType === 'scrimmage';
  const receivingSideId = getSeedReceivingSideId(trackerState);

  await clearAdvancedGames([MAESTRO_SEED_GAME_ID]);
  gameStore.resetGame();
  sessionStore.setActiveGameType('advanced');
  await seedMaestroTeamPrerequisites({ gameType });
  if (options.rosterView != null) {
    useSettingsStore.setState({ rosterViewMode: options.rosterView });
  }
  let playerNames = MAESTRO_SEED_PLAYERS;
  if (isScrimmage) {
    playerNames = MAESTRO_SCRIMMAGE_PLAYERS;
  } else if (options.includeBench) {
    playerNames = [...MAESTRO_SEED_PLAYERS, ...MAESTRO_SCRIMMAGE_BENCH_PLAYERS];
  }
  const team = buildSeedTeam(playerNames);
  setSeedTeam(team);

  if (options.includeBench && !isScrimmage) {
    await useLinePresetsStore.getState().importPresetsForTeam(team.id, [
      {
        id: 'maestro-full-squad',
        name: 'Full squad',
        teamId: team.id,
        playerIds: team.roster.map((player) => player.id),
      },
      {
        id: 'maestro-starting-line',
        name: 'Starting line',
        teamId: team.id,
        playerIds: MAESTRO_SEED_PLAYERS.map(getMaestroSeedPlayerId),
      },
    ]);
  }

  const participants: Participant[] = team.roster.map((player) => ({
    id: player.id,
    name: player.name,
    sourcePlayerId: player.id,
    matchingType: player.matchingType,
    role: player.role,
  }));

  const focusLineIds = participants
    .slice(0, MAESTRO_SEED_PLAYERS.length)
    .map((participant) => participant.id);
  const lines = [
    {
      sideId: FOCUS_SIDE_ID,
      participantIds: focusLineIds,
    },
  ];
  if (isScrimmage) {
    lines.push({
      sideId: OPP_SIDE_ID,
      participantIds: participants
        .slice(MAESTRO_SEED_PLAYERS.length, MAESTRO_SEED_PLAYERS.length * 2)
        .map((participant) => participant.id),
    });
  }

  advancedStore.createGame({
    id: MAESTRO_SEED_GAME_ID,
    gameType,
    focusSideId: FOCUS_SIDE_ID,
    initialReceivingSideId: receivingSideId,
    sides: [
      {
        id: FOCUS_SIDE_ID,
        label: isScrimmage ? 'Light' : team.name,
        sourceTeamId: team.id,
        trackingMode: 'full-roster',
      },
      {
        id: OPP_SIDE_ID,
        label: isScrimmage ? 'Dark' : useSettingsStore.getState().otherSideTeamName,
        sourceTeamId: isScrimmage ? team.id : undefined,
        trackingMode: isScrimmage ? 'full-roster' : 'anonymous',
      },
    ],
    participants,
    format: {
      lineSize: DEFAULT_LINE_SIZE,
      gameTo,
      halftimeEnabled: true,
      ...getSeedCapFormat(capMode),
      timeoutsPerHalf: 2,
      floaterEnabled: true,
    },
  });

  advancedStore.recordPull({
    lines,
    puller: getSeedPuller(gameType, receivingSideId),
    result: 'inbound',
  });

  seedTrackerState(trackerState, gameType);

  if (capMode === 'softActive' || capMode === 'bothActive') {
    backdateCurrentPointStartForActiveCap();
  }

  const seededGame = useAdvancedTrackingStore.getState().currentGame;
  if (seededGame != null) {
    await savedAdvancedGamesStore.saveGame(seededGame);
  }
}
