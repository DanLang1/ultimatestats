import AsyncStorage from '@react-native-async-storage/async-storage';
import { captureException } from '@sentry/react-native';

import { buildAnalyticsGame } from '@/lib/advancedTracking/buildAnalyticsGame';
import { getActiveLineIds } from '@/lib/advancedTracking/lineup';
import { getActivePlayElapsedMsAt } from '@/lib/advancedTracking/pointClock';
import {
  loadAdvancedGameHistorySnapshot,
  upsertAdvancedGame,
  upsertAdvancedLiveSnapshot,
} from '@/lib/advancedTracking/storage';
import { deriveAdvancedGameSummary } from '@/lib/advancedTracking/summary';
import { getSideTimeoutState } from '@/lib/advancedTracking/trackingDisplayHelpers';
import {
  getActiveAdvancedGame,
  getCurrentPoint,
  getEffectiveGameTo,
  getGameScore,
  hasPointEnded,
  isAdvancedGameOver,
} from '@/lib/advancedTracking/trackingUtils';
import { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import {
  DEFAULT_HALFTIME_BREAK_SECONDS,
  DEFAULT_LINE_SIZE,
  MAX_ADVANCED_GAME_NOTE_LENGTH,
} from '@/lib/constants';
import { useSettingsStore } from '@/store/settingsStore';

import { resolvePendingNextPointLines } from '../advancedTracking/pendingLineSelection';
import { useSavedAdvancedGamesStore } from '../advancedTracking/savedGamesStore';
import type {
  AdvancedTrackingState,
  CreateAdvancedGameInput,
} from '../advancedTracking/trackingStore.types';
import { useAdvancedTrackingStore } from './captureTestStore';

jest.mock('@react-native-async-storage/async-storage', () => ({
  // The team store reads storage while this module loads, before beforeEach configures the mock.
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

jest.mock('@/lib/advancedTracking/storage', () => ({
  deleteAdvancedGameRecord: jest.fn().mockResolvedValue(undefined),
  loadAdvancedGame: jest.fn().mockResolvedValue(null),
  loadAdvancedGameHistorySnapshot: jest.fn().mockResolvedValue(null),
  loadAdvancedGameSummaries: jest.fn().mockResolvedValue([]),
  upsertAdvancedGame: jest.fn(async (game) => ({
    id: game.id,
    schemaVersion: game.schemaVersion,
    createdAt: game.createdAt,
    updatedAt: game.updatedAt,
    importedAt: game.importedAt,
    playedAt: null,
    sortTimestamp: game.createdAt,
    status: game.status,
    gameType: game.gameType,
    focusSideId: game.focusSideId,
    focusSourceTeamId: 'focus-team',
    myTeamName: 'Home',
    opponentName: 'Away',
    myScore: 0,
    opponentScore: 0,
    pointsTracked: game.points?.length ?? 0,
  })),
  upsertAdvancedLiveSnapshot: jest.fn(async ({ game }) => ({
    id: game.id,
    schemaVersion: game.schemaVersion,
    createdAt: game.createdAt,
    updatedAt: game.updatedAt,
    importedAt: game.importedAt,
    playedAt: null,
    sortTimestamp: game.createdAt,
    status: game.status,
    gameType: game.gameType,
    focusSideId: game.focusSideId,
    focusSourceTeamId: 'focus-team',
    myTeamName: 'Home',
    opponentName: 'Away',
    myScore: 0,
    opponentScore: 0,
    pointsTracked: game.points?.length ?? 0,
  })),
}));

const mockedAsyncStorage = AsyncStorage as jest.Mocked<typeof AsyncStorage>;

const homeSideId = 'home';
const awaySideId = 'away';

const august = { refType: 'participant' as const, participantId: 'p-august' };
const meves = { refType: 'participant' as const, participantId: 'p-meves' };
const untracked = { refType: 'untracked' as const };

const homeLines = [
  { sideId: homeSideId, participantIds: [august.participantId, meves.participantId] },
];
const homeLinesAugust = [{ sideId: homeSideId, participantIds: [august.participantId] }];

function resetStore() {
  useAdvancedTrackingStore.setState({
    currentGameId: null,
    currentGame: null,
    undoStack: [],
    pendingNextPointLineSelection: null,
    isHalftimeBreakActive: false,
    halftimeTimerStartedAt: null,
    halftimeTimerDurationSeconds: DEFAULT_HALFTIME_BREAK_SECONDS,
  });
}

function createGame(gameTo = 15, initialReceivingSideId = homeSideId): string {
  return useAdvancedTrackingStore.getState().createGame({
    focusSideId: homeSideId,
    initialReceivingSideId,
    sides: [
      { id: homeSideId, label: 'Home', sourceTeamId: 'focus-team', trackingMode: 'full-roster' },
      { id: awaySideId, label: 'Away', trackingMode: 'anonymous' },
    ],
    participants: [
      { id: august.participantId, name: 'August' },
      { id: meves.participantId, name: 'Meves' },
    ],
    format: { lineSize: DEFAULT_LINE_SIZE, gameTo },
    metadata: { title: 'Showcase Game' },
  });
}

function createDualTrackedScrimmage(lineSize = DEFAULT_LINE_SIZE) {
  const participants = Array.from({ length: 18 }, (_, index) => ({
    id: `scrim-player-${index + 1}`,
    name: `Scrim Player ${index + 1}`,
  }));
  const lightIds = participants.slice(0, lineSize).map((participant) => participant.id);
  const darkIds = participants.slice(lineSize, lineSize * 2).map((participant) => participant.id);

  useAdvancedTrackingStore.getState().createGame({
    id: 'dual-tracked-scrimmage',
    gameType: 'scrimmage',
    focusSideId: homeSideId,
    initialReceivingSideId: homeSideId,
    sides: [
      { id: homeSideId, label: 'Light', sourceTeamId: 'focus-team', trackingMode: 'full-roster' },
      { id: awaySideId, label: 'Dark', trackingMode: 'full-roster' },
    ],
    participants,
    format: { lineSize, gameTo: 15 },
  });
  useAdvancedTrackingStore.getState().recordPull({
    lines: [
      { sideId: homeSideId, participantIds: lightIds },
      { sideId: awaySideId, participantIds: darkIds },
    ],
    puller: { refType: 'participant', participantId: darkIds[0] },
    receiver: { refType: 'participant', participantId: lightIds[0] },
    result: 'inbound',
  });

  return {
    lightIds,
    darkIds,
    lightBenchId: participants[14].id,
    darkBenchId: participants[15].id,
    lightCorrectionId: participants[16].id,
    darkCorrectionId: participants[17].id,
  };
}

function getCurrentGame(): AdvancedTrackedGame | null {
  return getActiveAdvancedGame(useAdvancedTrackingStore.getState());
}

function undoEntryForTest(game: AdvancedTrackedGame) {
  return {
    kind: 'action' as const,
    pointId: game.points[0]?.id ?? 'point-1',
    possessionId: game.points[0]?.possessions[0]?.id ?? 'possession-1',
    actionId: game.points[0]?.possessions[0]?.actions[0]?.id ?? 'action-1',
  };
}

const loadActiveGameSnapshot = useSavedAdvancedGamesStore.getState().loadActiveGameSnapshot;

describe('advancedTrackingStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedAsyncStorage.getItem.mockResolvedValue(null);
    mockedAsyncStorage.setItem.mockResolvedValue(undefined);
    resetStore();
  });

  it('creates a fresh advanced game directly in savedGames', () => {
    const gameId = createGame();
    const { currentGameId, currentGame } = useAdvancedTrackingStore.getState();

    expect(currentGameId).toBe(gameId);
    expect(currentGame).not.toBeNull();
    expect(currentGame!.id).toBe(gameId);
    expect(currentGame!.status).toBe('in_progress');
    expect(currentGame!.gameType).toBe('game');
    expect(currentGame!.points).toEqual([]);
    expect(currentGame!.settings.locationMode).toBe('none');
    expect(currentGame!.settings.format?.gameTo).toBe(15);
    expect(currentGame!.settings.format?.halftimeAt).toBe(8);
    expect(mockedAsyncStorage.setItem).toHaveBeenCalledWith(
      'ultimatestats_advanced_tracking',
      expect.any(String),
    );
  });

  it('stores advanced cap settings on the game format when provided', () => {
    useAdvancedTrackingStore.getState().createGame({
      focusSideId: homeSideId,
      initialReceivingSideId: homeSideId,
      sides: [
        { id: homeSideId, label: 'Home', sourceTeamId: 'focus-team', trackingMode: 'full-roster' },
        { id: awaySideId, label: 'Away', trackingMode: 'anonymous' },
      ],
      participants: [
        { id: august.participantId, name: 'August' },
        { id: meves.participantId, name: 'Meves' },
      ],
      format: {
        lineSize: DEFAULT_LINE_SIZE,
        gameTo: 15,
        softCapEnabled: false,
        hardCapEnabled: true,
      },
    });

    const { currentGame } = useAdvancedTrackingStore.getState();
    expect(currentGame!.settings.format).toMatchObject({
      softCapEnabled: false,
      hardCapEnabled: true,
    });
  });

  it('does not replace a new game with a stale async load', async () => {
    createGame();
    const staleGame = useAdvancedTrackingStore.getState().currentGame!;
    useAdvancedTrackingStore.setState({ currentGameId: staleGame.id, currentGame: null });

    let resolveLoad: (snapshot: { game: AdvancedTrackedGame; undoStack: [] }) => void = () =>
      undefined;
    const loadPromise = new Promise<{ game: AdvancedTrackedGame; undoStack: [] }>((resolve) => {
      resolveLoad = resolve;
    });
    const loadGameSpy = jest
      .spyOn(useSavedAdvancedGamesStore.getState(), 'loadActiveGameSnapshot')
      .mockReturnValue(loadPromise);

    const staleLoad = useAdvancedTrackingStore.getState().loadCurrentGame();
    const newGameId = createGame();
    resolveLoad({ game: staleGame, undoStack: [] });
    await staleLoad;

    expect(useAdvancedTrackingStore.getState().currentGameId).toBe(newGameId);
    expect(useAdvancedTrackingStore.getState().currentGame?.id).toBe(newGameId);
    loadGameSpy.mockRestore();
  });

  it('does not replace newer state when a same-game load resolves late', async () => {
    createGame();
    const staleGame = structuredClone(useAdvancedTrackingStore.getState().currentGame!);
    useAdvancedTrackingStore.setState({ currentGame: null });

    let resolveLoad: (snapshot: { game: AdvancedTrackedGame; undoStack: [] }) => void = () =>
      undefined;
    const loadPromise = new Promise<{ game: AdvancedTrackedGame; undoStack: [] }>((resolve) => {
      resolveLoad = resolve;
    });
    const loadGameSpy = jest
      .spyOn(useSavedAdvancedGamesStore.getState(), 'loadActiveGameSnapshot')
      .mockReturnValue(loadPromise);

    const staleLoad = useAdvancedTrackingStore.getState().loadCurrentGame();
    const newerGame = { ...staleGame, updatedAt: staleGame.updatedAt + 1 };
    useAdvancedTrackingStore.setState({ currentGame: newerGame });
    resolveLoad({ game: staleGame, undoStack: [] });
    await staleLoad;

    expect(useAdvancedTrackingStore.getState().currentGame).toBe(newerGame);
    loadGameSpy.mockRestore();
  });

  it('bypasses the saved-game cache when loading an active game snapshot', async () => {
    createGame();
    const game = structuredClone(getCurrentGame()!);
    const cachedGame = { ...game, updatedAt: game.updatedAt - 1 };
    useSavedAdvancedGamesStore.setState({ gamesById: { [game.id]: cachedGame } });
    jest.mocked(loadAdvancedGameHistorySnapshot).mockResolvedValueOnce({
      game,
      undoStack: [undoEntryForTest(game)],
    });

    const snapshot = await loadActiveGameSnapshot(game.id);

    expect(loadAdvancedGameHistorySnapshot).toHaveBeenCalledWith(game.id);
    expect(snapshot?.game).toBe(game);
  });

  it('keeps undo history out of the AsyncStorage recovery snapshot', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    expect(useAdvancedTrackingStore.getState().undoStack).toHaveLength(1);
    const advancedTrackingWrites = mockedAsyncStorage.setItem.mock.calls.filter(
      ([key]) => key === 'ultimatestats_advanced_tracking',
    );
    const lastWrite = advancedTrackingWrites.at(-1);
    expect(lastWrite).toBeDefined();

    const persistedPayload = JSON.parse(lastWrite![1]);
    expect(persistedPayload.version).toBe(1);
    expect(persistedPayload.state).not.toHaveProperty('undoStack');
  });

  it('persists history-only clearing even when the game identity is unchanged', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    const game = getCurrentGame()!;
    jest.mocked(upsertAdvancedLiveSnapshot).mockClear();

    useAdvancedTrackingStore.setState({ undoStack: [] });

    expect(upsertAdvancedLiveSnapshot).toHaveBeenCalledWith({ game, undoStack: [] });
  });

  it('captures matching restart snapshots after pull amendment, undo, goal, and a new pull', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    expect(upsertAdvancedLiveSnapshot).toHaveBeenLastCalledWith({
      game: getCurrentGame(),
      undoStack: useAdvancedTrackingStore.getState().undoStack,
    });

    useAdvancedTrackingStore.getState().amendOpeningPullAsDropped(august);
    expect(upsertAdvancedLiveSnapshot).toHaveBeenLastCalledWith({
      game: getCurrentGame(),
      undoStack: useAdvancedTrackingStore.getState().undoStack,
    });

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);
    expect(upsertAdvancedLiveSnapshot).toHaveBeenLastCalledWith({
      game: getCurrentGame(),
      undoStack: useAdvancedTrackingStore.getState().undoStack,
    });

    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    expect(upsertAdvancedLiveSnapshot).toHaveBeenLastCalledWith({
      game: getCurrentGame(),
      undoStack: useAdvancedTrackingStore.getState().undoStack,
    });

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: august,
      receiver: untracked,
      result: 'inbound',
    });
    expect(upsertAdvancedLiveSnapshot).toHaveBeenLastCalledWith({
      game: getCurrentGame(),
      undoStack: useAdvancedTrackingStore.getState().undoStack,
    });
  });

  it('captures a winning goal with undo history before Finish discards it', () => {
    createGame(1);
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    expect(isAdvancedGameOver(getCurrentGame()!)).toBe(true);
    expect(upsertAdvancedLiveSnapshot).toHaveBeenLastCalledWith({
      game: getCurrentGame(),
      undoStack: useAdvancedTrackingStore.getState().undoStack,
    });
    expect(useAdvancedTrackingStore.getState().undoStack.length).toBeGreaterThan(0);
  });

  it('discards a version-zero persisted undo stack while preserving active-game recovery', async () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    const game = structuredClone(getCurrentGame()!);
    const legacyUndoStack = structuredClone(useAdvancedTrackingStore.getState().undoStack);

    resetStore();
    jest.clearAllMocks();
    mockedAsyncStorage.getItem.mockResolvedValueOnce(
      JSON.stringify({
        version: 0,
        state: {
          currentGameId: game.id,
          undoStack: legacyUndoStack,
          pendingNextPointLineSelection: null,
          isHalftimeBreakActive: false,
          halftimeTimerStartedAt: null,
          halftimeTimerDurationSeconds: DEFAULT_HALFTIME_BREAK_SECONDS,
        },
      }),
    );
    mockedAsyncStorage.setItem.mockResolvedValue(undefined);
    const loadGameSpy = jest
      .spyOn(useSavedAdvancedGamesStore.getState(), 'loadActiveGameSnapshot')
      .mockResolvedValue({ game, undoStack: [] });

    await useAdvancedTrackingStore.persist.rehydrate();
    await Promise.resolve();

    expect(useAdvancedTrackingStore.getState()).toMatchObject({
      currentGameId: game.id,
      undoStack: [],
    });
    expect(loadGameSpy).toHaveBeenCalledWith(game.id);
    const migratedWrite = mockedAsyncStorage.setItem.mock.calls.at(-1);
    expect(migratedWrite).toBeDefined();
    const migratedPayload = JSON.parse(migratedWrite![1]);
    expect(migratedPayload.version).toBe(1);
    expect(migratedPayload.state).not.toHaveProperty('undoStack');
    loadGameSpy.mockRestore();
  });

  it('rejects and reports an unsupported persisted recovery version instead of misreading it', async () => {
    resetStore();
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const loadGameSpy = jest.spyOn(useSavedAdvancedGamesStore.getState(), 'loadActiveGameSnapshot');
    mockedAsyncStorage.getItem.mockResolvedValueOnce(
      JSON.stringify({
        version: 2,
        state: {
          currentGameId: 'future-game',
          pendingNextPointLineSelection: null,
          isHalftimeBreakActive: false,
          halftimeTimerStartedAt: null,
          halftimeTimerDurationSeconds: DEFAULT_HALFTIME_BREAK_SECONDS,
        },
      }),
    );

    await useAdvancedTrackingStore.persist.rehydrate();
    await Promise.resolve();

    expect(useAdvancedTrackingStore.getState().currentGameId).toBeNull();
    expect(loadGameSpy).not.toHaveBeenCalled();
    expect(captureException).toHaveBeenCalledWith(expect.any(Error), {
      tags: { area: 'store-hydration' },
      extra: { store: 'advanced-tracking' },
    });
    loadGameSpy.mockRestore();
  });

  it('persists active halftime timer state', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordThrow({
      thrower: august,
      result: 'goal',
      toPlayer: meves,
    });

    expect(useAdvancedTrackingStore.getState().triggerHalftimeEarly()).toBe(true);
    useAdvancedTrackingStore.getState().startHalftimeTimer();

    const { halftimeTimerStartedAt } = useAdvancedTrackingStore.getState();
    const advancedTrackingWrites = mockedAsyncStorage.setItem.mock.calls.filter(
      ([key]) => key === 'ultimatestats_advanced_tracking',
    );
    const lastWrite = advancedTrackingWrites.at(-1);
    expect(lastWrite).toBeDefined();

    const persistedPayload = JSON.parse(lastWrite![1]);
    expect(persistedPayload.state).not.toHaveProperty('isHalftimeBreakActive');
    expect(persistedPayload.state.halftimeTimerStartedAt).toBe(halftimeTimerStartedAt);
    expect(persistedPayload.state.halftimeTimerDurationSeconds).toBe(
      DEFAULT_HALFTIME_BREAK_SECONDS,
    );
  });

  it('rederives halftime break to false on loadCurrentGame when canonical game is past halftime', async () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    expect(useAdvancedTrackingStore.getState().triggerHalftimeEarly()).toBe(true);
    useAdvancedTrackingStore.getState().startHalftimeTimer();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: august,
      receiver: untracked,
      result: 'inbound',
    });

    const gamePastHalftime = structuredClone(getCurrentGame()!);
    resetStore();
    jest.clearAllMocks();

    mockedAsyncStorage.getItem.mockResolvedValueOnce(
      JSON.stringify({
        version: 1,
        state: {
          currentGameId: gamePastHalftime.id,
          pendingNextPointLineSelection: null,
          isHalftimeBreakActive: true,
          halftimeTimerStartedAt: Date.now(),
          halftimeTimerDurationSeconds: DEFAULT_HALFTIME_BREAK_SECONDS,
        },
      }),
    );
    const loadGameSpy = jest
      .spyOn(useSavedAdvancedGamesStore.getState(), 'loadActiveGameSnapshot')
      .mockResolvedValue({ game: gamePastHalftime, undoStack: [] });

    await useAdvancedTrackingStore.persist.rehydrate();
    await Promise.resolve();

    expect(useAdvancedTrackingStore.getState().isHalftimeBreakActive).toBe(false);
    expect(useAdvancedTrackingStore.getState().halftimeTimerStartedAt).toBeNull();
    loadGameSpy.mockRestore();
  });

  it('rederives halftime break to true on loadCurrentGame when canonical game is at halftime', async () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    expect(useAdvancedTrackingStore.getState().triggerHalftimeEarly()).toBe(true);

    const gameAtHalftime = structuredClone(getCurrentGame()!);
    resetStore();
    jest.clearAllMocks();

    mockedAsyncStorage.getItem.mockResolvedValueOnce(
      JSON.stringify({
        version: 1,
        state: {
          currentGameId: gameAtHalftime.id,
          pendingNextPointLineSelection: null,
          isHalftimeBreakActive: false,
          halftimeTimerStartedAt: null,
          halftimeTimerDurationSeconds: DEFAULT_HALFTIME_BREAK_SECONDS,
        },
      }),
    );
    const loadGameSpy = jest
      .spyOn(useSavedAdvancedGamesStore.getState(), 'loadActiveGameSnapshot')
      .mockResolvedValue({ game: gameAtHalftime, undoStack: [] });

    await useAdvancedTrackingStore.persist.rehydrate();
    await Promise.resolve();

    expect(useAdvancedTrackingStore.getState().isHalftimeBreakActive).toBe(true);
    loadGameSpy.mockRestore();
  });

  it('preserves active timer progress on loadCurrentGame when canonical game is at halftime', async () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    expect(useAdvancedTrackingStore.getState().triggerHalftimeEarly()).toBe(true);

    const gameAtHalftime = structuredClone(getCurrentGame()!);
    resetStore();
    jest.clearAllMocks();

    const startedAt = Date.now() - 5000;
    mockedAsyncStorage.getItem.mockResolvedValueOnce(
      JSON.stringify({
        version: 1,
        state: {
          currentGameId: gameAtHalftime.id,
          pendingNextPointLineSelection: null,
          halftimeTimerStartedAt: startedAt,
          halftimeTimerDurationSeconds: 420,
        },
      }),
    );
    const loadGameSpy = jest
      .spyOn(useSavedAdvancedGamesStore.getState(), 'loadActiveGameSnapshot')
      .mockResolvedValue({ game: gameAtHalftime, undoStack: [] });

    await useAdvancedTrackingStore.persist.rehydrate();
    await Promise.resolve();

    expect(useAdvancedTrackingStore.getState().isHalftimeBreakActive).toBe(true);
    expect(useAdvancedTrackingStore.getState().halftimeTimerStartedAt).toBe(startedAt);
    expect(useAdvancedTrackingStore.getState().halftimeTimerDurationSeconds).toBe(420);
    loadGameSpy.mockRestore();
  });

  it('synchronizes halftime break state when importAdvancedGame updates current game', async () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    expect(useAdvancedTrackingStore.getState().triggerHalftimeEarly()).toBe(true);

    const halftimeGame = structuredClone(getCurrentGame()!);
    useAdvancedTrackingStore.getState().clearHalftimeBreak();
    expect(useAdvancedTrackingStore.getState().isHalftimeBreakActive).toBe(false);

    await useAdvancedTrackingStore
      .getState()
      .importAdvancedGame(halftimeGame, { keepLocalNotes: false });

    expect(useAdvancedTrackingStore.getState().isHalftimeBreakActive).toBe(true);
  });

  it('rederives halftime from a frozen canonical game without mutating it', async () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    expect(useAdvancedTrackingStore.getState().triggerHalftimeEarly()).toBe(true);

    const halftimeGame = structuredClone(getCurrentGame()!);
    const originalTransitions = halftimeGame.gameTransitions;
    Object.freeze(halftimeGame);
    useAdvancedTrackingStore.setState({ currentGame: null, isHalftimeBreakActive: false });
    jest.clearAllMocks();

    const loadGameSpy = jest
      .spyOn(useSavedAdvancedGamesStore.getState(), 'loadActiveGameSnapshot')
      .mockResolvedValue({ game: halftimeGame, undoStack: [] });

    const loadedGame = await useAdvancedTrackingStore.getState().loadCurrentGame();

    expect(loadedGame?.id).toBe(halftimeGame.id);
    expect(useAdvancedTrackingStore.getState().isHalftimeBreakActive).toBe(true);
    const liveTransitions = useAdvancedTrackingStore.getState().currentGame?.gameTransitions;
    expect(liveTransitions).not.toBe(originalTransitions);
    expect(liveTransitions).toEqual(originalTransitions);
    expect(halftimeGame.gameTransitions).toBe(originalTransitions);
    loadGameSpy.mockRestore();
  });

  it('persists a partial next-point line without adding it to game history', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    const afterPointId = getCurrentGame()?.points[0].id;
    useAdvancedTrackingStore
      .getState()
      .savePendingNextPointLineSelection(homeSideId, [august.participantId]);

    expect(useAdvancedTrackingStore.getState().pendingNextPointLineSelection).toEqual({
      gameId: getCurrentGame()?.id,
      afterPointId,
      participantIdsBySide: { [homeSideId]: [august.participantId] },
    });
    expect(getCurrentGame()?.points).toHaveLength(1);

    const advancedTrackingWrites = mockedAsyncStorage.setItem.mock.calls.filter(
      ([key]) => key === 'ultimatestats_advanced_tracking',
    );
    const persistedPayload = JSON.parse(advancedTrackingWrites.at(-1)![1]);
    expect(persistedPayload.state.pendingNextPointLineSelection).toEqual(
      useAdvancedTrackingStore.getState().pendingNextPointLineSelection,
    );
  });

  it('keeps the pending next-point line when halftime starts', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    useAdvancedTrackingStore
      .getState()
      .savePendingNextPointLineSelection(homeSideId, [august.participantId]);

    const pendingSelection = useAdvancedTrackingStore.getState().pendingNextPointLineSelection;

    expect(useAdvancedTrackingStore.getState().triggerHalftimeEarly()).toBe(true);
    expect(useAdvancedTrackingStore.getState().pendingNextPointLineSelection).toEqual(
      pendingSelection,
    );
  });

  it('restores the pending next-point line and undo history from one active-game snapshot', async () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    useAdvancedTrackingStore
      .getState()
      .savePendingNextPointLineSelection(homeSideId, [august.participantId]);

    const game = getCurrentGame()!;
    const pendingSelection = useAdvancedTrackingStore.getState().pendingNextPointLineSelection;
    const undoStack = structuredClone(useAdvancedTrackingStore.getState().undoStack);
    expect(undoStack.length).toBeGreaterThan(0);
    useAdvancedTrackingStore.setState({ currentGame: null });
    const loadGameSpy = jest
      .spyOn(useSavedAdvancedGamesStore.getState(), 'loadActiveGameSnapshot')
      .mockResolvedValue({ game, undoStack });

    await useAdvancedTrackingStore.getState().loadCurrentGame();

    expect(useAdvancedTrackingStore.getState().pendingNextPointLineSelection).toEqual(
      pendingSelection,
    );
    expect(useAdvancedTrackingStore.getState().undoStack).toEqual(undoStack);
    loadGameSpy.mockRestore();
  });

  it('drops and reports a loaded undo history that references a missing action', async () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    const game = getCurrentGame()!;
    const undoStack = [
      ...useAdvancedTrackingStore.getState().undoStack,
      { ...undoEntryForTest(game), actionId: 'missing-action' },
    ];
    useAdvancedTrackingStore.setState({ currentGame: null });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const loadGameSpy = jest
      .spyOn(useSavedAdvancedGamesStore.getState(), 'loadActiveGameSnapshot')
      .mockResolvedValue({ game, undoStack });

    await useAdvancedTrackingStore.getState().loadCurrentGame();

    expect(useAdvancedTrackingStore.getState().currentGame).toEqual(game);
    expect(useAdvancedTrackingStore.getState().undoStack).toEqual([]);
    expect(captureException).toHaveBeenCalledWith(expect.any(Error), {
      tags: { area: 'advanced-undo-stack-load' },
      extra: undefined,
    });
    loadGameSpy.mockRestore();
  });

  it('clears in-memory undo history when an import replaces the active game', async () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    const replacementGame = structuredClone(getCurrentGame()!);
    replacementGame.updatedAt += 1;

    expect(useAdvancedTrackingStore.getState().undoStack.length).toBeGreaterThan(0);

    await useAdvancedTrackingStore
      .getState()
      .importAdvancedGame(replacementGame, { keepLocalNotes: false });

    expect(useAdvancedTrackingStore.getState().undoStack).toEqual([]);
  });

  it('runs a 5v5 scrimmage on its configured line size', () => {
    const { lightIds, darkIds } = createDualTrackedScrimmage(5);
    const game = getCurrentGame();
    expect(game?.settings.format?.lineSize).toBe(5);
    expect(game?.points[0].lines.map((line) => line.participantIds.length)).toEqual([5, 5]);

    useAdvancedTrackingStore.getState().recordThrow({
      thrower: { refType: 'participant', participantId: lightIds[0] },
      result: 'goal',
      toPlayer: { refType: 'participant', participantId: lightIds[1] },
    });
    useAdvancedTrackingStore.getState().savePendingNextPointLineSelection(homeSideId, lightIds);
    useAdvancedTrackingStore.getState().savePendingNextPointLineSelection(awaySideId, darkIds);

    const { pendingNextPointLineSelection } = useAdvancedTrackingStore.getState();
    expect(resolvePendingNextPointLines(getCurrentGame(), pendingNextPointLineSelection)).toEqual([
      { sideId: homeSideId, participantIds: lightIds },
      { sideId: awaySideId, participantIds: darkIds },
    ]);
  });

  it('keeps pending next-point selections separate for each tracked side', () => {
    const { lightIds, darkIds } = createDualTrackedScrimmage();
    useAdvancedTrackingStore.getState().recordThrow({
      thrower: { refType: 'participant', participantId: lightIds[0] },
      result: 'goal',
      toPlayer: { refType: 'participant', participantId: lightIds[1] },
    });

    useAdvancedTrackingStore
      .getState()
      .savePendingNextPointLineSelection(homeSideId, lightIds.slice(0, 3));
    useAdvancedTrackingStore
      .getState()
      .savePendingNextPointLineSelection(awaySideId, darkIds.slice(0, 2));

    expect(
      useAdvancedTrackingStore.getState().pendingNextPointLineSelection?.participantIdsBySide,
    ).toEqual({
      [homeSideId]: lightIds.slice(0, 3),
      [awaySideId]: darkIds.slice(0, 2),
    });
  });

  it('clears the pending next-point line when the pull creates that point', () => {
    createGame();
    useAdvancedTrackingStore
      .getState()
      .savePendingNextPointLineSelection(homeSideId, [august.participantId]);

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    expect(useAdvancedTrackingStore.getState().pendingNextPointLineSelection).toBeNull();
  });

  it('clears the pending next-point line when undo reopens the completed point', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    useAdvancedTrackingStore
      .getState()
      .savePendingNextPointLineSelection(homeSideId, [august.participantId]);

    useAdvancedTrackingStore.getState().undoLastOperation();

    expect(useAdvancedTrackingStore.getState().pendingNextPointLineSelection).toBeNull();
  });

  it('derives halftimeAt as ceil(gameTo / 2)', () => {
    useAdvancedTrackingStore.getState().createGame({
      focusSideId: homeSideId,
      initialReceivingSideId: homeSideId,
      sides: [
        { id: homeSideId, label: 'Home', sourceTeamId: 'focus-team', trackingMode: 'full-roster' },
        { id: awaySideId, label: 'Away', trackingMode: 'anonymous' },
      ],
      participants: [],
      format: { lineSize: DEFAULT_LINE_SIZE, gameTo: 11 },
    });
    const { currentGame } = useAdvancedTrackingStore.getState();
    expect(currentGame!.settings.format?.halftimeAt).toBe(6);
  });

  it('recordPull creates the point and records the pull atomically', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLines,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    const game = getCurrentGame() as AdvancedTrackedGame;
    expect(game.points).toHaveLength(1);
    expect(game.points[0].lines).toEqual(homeLines);
    expect(game.points[0].startedAt).toBeDefined();
    expect(game.points[0].possessions).toHaveLength(1);
    expect(game.points[0].possessions[0].actions[0].kind).toBe('pull');
  });

  it('records an anonymous opponent outcome in one update and returns the outcome action id', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLines,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'pickup', player: august });
    useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'throwaway' });

    const listener = jest.fn();
    const unsubscribe = useAdvancedTrackingStore.subscribe(listener);
    const result = useAdvancedTrackingStore
      .getState()
      .recordCaptureIntent({ kind: 'anonymous-opponent-goal' });
    unsubscribe();

    expect(result.ok).toBe(true);
    const opponentActions = getCurrentPoint(getCurrentGame())?.possessions[1].actions ?? [];
    expect(opponentActions.map((action) => action.kind)).toEqual(['disc_pickup', 'throw']);
    expect(result).toEqual({ ok: true, actionId: opponentActions[1].id });
    expect(listener).toHaveBeenCalledTimes(1);

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);
    expect(getCurrentPoint(getCurrentGame())?.possessions[1].actions).toEqual([
      expect.objectContaining({ kind: 'disc_pickup', player: untracked }),
    ]);
  });

  it('records and undoes a direct self-goal with the existing goal and assist attribution', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLines,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'pickup', player: august });

    const result = useAdvancedTrackingStore
      .getState()
      .recordCaptureIntent({ kind: 'goal', scorer: august });
    expect(result.ok).toBe(true);

    const game = getCurrentGame()!;
    const goalAction = getCurrentPoint(game)?.possessions[0].actions.at(-1);
    expect(goalAction).toMatchObject({
      kind: 'throw',
      result: 'goal',
      thrower: august,
      toPlayer: august,
    });
    const selfGoalAttributions = buildAnalyticsGame(game).attributions.filter(
      (attribution) =>
        attribution.participantId === august.participantId &&
        (attribution.type === 'goal' || attribution.type === 'assist'),
    );
    expect(selfGoalAttributions.map((attribution) => attribution.type).sort()).toEqual([
      'assist',
      'goal',
    ]);

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);
    const revivedPoint = getCurrentPoint(getCurrentGame());
    expect(revivedPoint?.possessions[0].actions.at(-1)).toMatchObject({ kind: 'disc_pickup' });
    expect(getGameScore(getCurrentGame()!)).toEqual({ [homeSideId]: 0, [awaySideId]: 0 });
  });

  it('records a simple hold and builds analytics from the game', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLines,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordThrow({
      thrower: august,
      result: 'goal',
      toPlayer: meves,
    });

    const game = getCurrentGame() as AdvancedTrackedGame;
    const analytics = buildAnalyticsGame(game);

    expect(game.points).toHaveLength(1);
    expect(game.points[0].possessions).toHaveLength(1);
    expect(analytics.points).toHaveLength(1);
    expect(analytics.points[0].state).toBe('hold');
    expect(analytics.points[0].scoringSideId).toBe(homeSideId);
    expect(analytics.attributions.some((attr) => attr.type === 'assist')).toBe(true);
    expect(analytics.attributions.some((attr) => attr.type === 'goal')).toBe(true);
  });

  it('creates a new possession when a turnover is followed by a pickup', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordThrow({ thrower: august, result: 'throwaway' });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: awaySideId, player: untracked });

    const point = getCurrentPoint(getCurrentGame());

    expect(point?.possessions).toHaveLength(2);
    expect(point?.possessions[0].sideId).toBe(homeSideId);
    expect(point?.possessions[1].sideId).toBe(awaySideId);
    expect(point?.possessions[1].actions[0].kind).toBe('disc_pickup');
  });

  it('attaches throw details to a throwaway and undoes them with the turnover', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    const actionId = useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'throwaway' });
    const point = getCurrentPoint(getCurrentGame())!;
    const possession = point.possessions[0];
    const undoCountBeforeClassification = useAdvancedTrackingStore.getState().undoStack.length;

    useAdvancedTrackingStore.getState().updateThrowType({
      pointId: point.id,
      possessionId: possession.id,
      actionId,
      type: 'huck',
    });

    const classifiedAction = getCurrentPoint(getCurrentGame())?.possessions[0].actions.at(-1);
    expect(classifiedAction).toMatchObject({
      id: actionId,
      kind: 'throw',
      result: 'throwaway',
      details: { type: 'huck' },
    });
    expect(useAdvancedTrackingStore.getState().undoStack).toHaveLength(
      undoCountBeforeClassification,
    );

    useAdvancedTrackingStore.getState().updateThrowType({
      pointId: point.id,
      possessionId: possession.id,
      actionId,
      type: undefined,
    });
    expect(getCurrentPoint(getCurrentGame())?.possessions[0].actions.at(-1)).toMatchObject({
      id: actionId,
      kind: 'throw',
      result: 'throwaway',
    });
    expect(getCurrentPoint(getCurrentGame())?.possessions[0].actions.at(-1)).not.toHaveProperty(
      'details',
    );

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);
    expect(getCurrentPoint(getCurrentGame())?.possessions[0].actions).toHaveLength(2);
    expect(getCurrentPoint(getCurrentGame())?.possessions[0].actions.at(-1)?.kind).toBe(
      'disc_pickup',
    );
  });

  it('rejects backfield reset details on a completed throw', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLines,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    const actionId = useAdvancedTrackingStore.getState().recordThrow({
      thrower: august,
      toPlayer: meves,
      result: 'complete',
    });
    const point = getCurrentPoint(getCurrentGame())!;

    expect(() =>
      useAdvancedTrackingStore.getState().updateThrowType({
        pointId: point.id,
        possessionId: point.possessions[0].id,
        actionId,
        type: 'backfield_reset',
      }),
    ).toThrow('Backfield reset details require a turnover result');
  });

  it('attaches huck details to a completed throw', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLines,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    const actionId = useAdvancedTrackingStore.getState().recordThrow({
      thrower: august,
      toPlayer: meves,
      result: 'complete',
    });
    const point = getCurrentPoint(getCurrentGame())!;

    useAdvancedTrackingStore.getState().updateThrowType({
      pointId: point.id,
      possessionId: point.possessions[0].id,
      actionId,
      type: 'huck',
    });

    expect(getCurrentPoint(getCurrentGame())?.possessions[0].actions.at(-1)).toMatchObject({
      id: actionId,
      result: 'complete',
      details: { type: 'huck' },
    });
  });

  it('rejects throw details for an anonymous side', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordThrow({ thrower: august, result: 'throwaway' });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: awaySideId, player: untracked });
    const actionId = useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: untracked, result: 'throwaway' });
    const point = getCurrentPoint(getCurrentGame())!;
    const possession = point.possessions.at(-1)!;

    expect(() =>
      useAdvancedTrackingStore.getState().updateThrowType({
        pointId: point.id,
        possessionId: possession.id,
        actionId,
        type: 'huck',
      }),
    ).toThrow('fully tracked sides');
  });

  it('undoes the last action and removes an empty turnover possession', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordThrow({ thrower: august, result: 'throwaway' });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: awaySideId, player: untracked });

    const didUndo = useAdvancedTrackingStore.getState().undoLastOperation();
    const point = getCurrentPoint(getCurrentGame());

    expect(didUndo).toBe(true);
    expect(point?.possessions).toHaveLength(1);
    expect(point?.possessions[0].actions.at(-1)?.kind).toBe('throw');
  });

  it('requires a holder before marking Red Zone for a fully tracked side', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    expect(() => useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(true)).toThrow(
      'current holder',
    );
  });

  it('clears Red Zone after an injury sub takes the holder off the field', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      result: 'ob',
    });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
    useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(true);
    const stoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
      sideId: homeSideId,
      changes: [
        { sideId: homeSideId, inIds: [meves.participantId], outIds: [august.participantId] },
      ],
    });
    useAdvancedTrackingStore.getState().resumeStoppage(stoppageId);

    expect(() => useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(true)).toThrow(
      'current holder',
    );
    useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(false);

    expect(getCurrentPoint(getCurrentGame())?.possessions.at(-1)?.redZone).toBeUndefined();
  });

  it('clears Red Zone when undoing the pickup that established a tracked holder', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      result: 'ob',
    });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
    useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(true);

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);

    const possession = getCurrentPoint(getCurrentGame())?.possessions[0];
    expect(possession?.actions).toEqual([expect.objectContaining({ kind: 'pull', result: 'ob' })]);
    expect(possession?.redZone).toBeUndefined();
  });

  it('refuses to mark a pull received by the untracked opponent as dropped', () => {
    createGame(15, awaySideId);
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: august,
      receiver: untracked,
      result: 'inbound',
    });

    expect(() => useAdvancedTrackingStore.getState().amendOpeningPullAsDropped(untracked)).toThrow(
      'Cannot mark the pull as dropped: the untracked opponent has the disc.',
    );
    expect(getCurrentPoint(getCurrentGame())?.possessions[0].actions[0]).toMatchObject({
      kind: 'pull',
      result: 'inbound',
    });
  });

  it('removes a Red Zone-only anonymous scaffold when the tag is cleared', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
    useAdvancedTrackingStore.getState().recordThrow({ thrower: august, result: 'throwaway' });
    useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(true);

    const markedPoint = getCurrentPoint(getCurrentGame());
    expect(markedPoint?.possessions).toHaveLength(2);
    expect(markedPoint?.possessions[1].redZone).toEqual({
      enteredAt: expect.any(Number),
      anonymousScaffold: true,
    });

    useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(false);

    const point = getCurrentPoint(getCurrentGame());
    expect(point?.possessions).toHaveLength(1);
    expect(point?.possessions[0].actions.at(-1)).toMatchObject({
      kind: 'throw',
      result: 'throwaway',
    });
  });

  it('retains an undoable anonymous pickup when Red Zone is selected in the same millisecond', () => {
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_234);
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
    useAdvancedTrackingStore.getState().recordThrow({ thrower: august, result: 'throwaway' });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: awaySideId, player: untracked });
    useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(true);

    expect(getCurrentPoint(getCurrentGame())?.possessions[1].redZone).toEqual({ enteredAt: 1_234 });

    useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(false);
    nowSpy.mockRestore();

    const point = getCurrentPoint(getCurrentGame());
    expect(point?.possessions).toHaveLength(2);
    expect(point?.possessions[1]).toMatchObject({
      actions: [{ kind: 'disc_pickup', player: untracked, recordedAt: 1_234 }],
    });
    expect(point?.possessions[1].redZone).toBeUndefined();
  });

  it('removes a dependent anonymous Red Zone possession when undoing a dropped-pull amendment', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().amendOpeningPullAsDropped(august);
    useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(true);

    expect(getCurrentPoint(getCurrentGame())?.possessions).toHaveLength(2);

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);

    const point = getCurrentPoint(getCurrentGame());
    expect(point?.possessions).toHaveLength(1);
    expect(point?.possessions[0].actions[0]).toMatchObject({ kind: 'pull', result: 'inbound' });
  });

  it('removes injury substitutions linked to a pruned anonymous Red Zone possession', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
    useAdvancedTrackingStore.getState().recordThrow({ thrower: august, result: 'throwaway' });
    useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(true);
    const stoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
      sideId: homeSideId,
      changes: [
        {
          sideId: homeSideId,
          inIds: [meves.participantId],
          outIds: [august.participantId],
        },
      ],
    });
    useAdvancedTrackingStore.getState().resumeStoppage(stoppageId);

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);

    const point = getCurrentPoint(getCurrentGame());
    expect(point?.possessions).toHaveLength(1);
    expect(point?.subs).toBeUndefined();
    expect(getActiveLineIds(point!, homeSideId)).toEqual([august.participantId]);
  });

  it('records a drop by the holder on the pass they just caught, and undo returns the disc', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLines,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
    useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'pass', receiver: meves });

    useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'drop', receiver: meves });

    const droppedPossession = getCurrentPoint(getCurrentGame())?.possessions[0];
    expect(droppedPossession?.actions.at(-1)).toMatchObject({
      kind: 'throw',
      result: 'drop',
      thrower: august,
      toPlayer: meves,
    });
    expect(() => buildAnalyticsGame(getCurrentGame()!)).not.toThrow();

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);

    const restoredPossession = getCurrentPoint(getCurrentGame())?.possessions[0];
    expect(restoredPossession?.actions.at(-1)).toMatchObject({
      kind: 'disc_pickup',
      player: august,
    });
  });

  it('records a goal on the pass the holder just caught, and undo returns the disc', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLines,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
    useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'pass', receiver: meves });

    useAdvancedTrackingStore
      .getState()
      .recordCaptureIntent({ kind: 'goal', scorer: meves, onCaughtPass: true });

    const game = getCurrentGame()!;
    expect(getCurrentPoint(game)?.possessions[0].actions).toHaveLength(3);
    expect(getGameScore(game)).toEqual({ [homeSideId]: 1, [awaySideId]: 0 });
    const credits = buildAnalyticsGame(game)
      .attributions.filter(
        (attribution) => attribution.type === 'goal' || attribution.type === 'assist',
      )
      .map((attribution) => [attribution.type, attribution.participantId]);
    expect(credits).toEqual(
      expect.arrayContaining([
        ['assist', august.participantId],
        ['goal', meves.participantId],
      ]),
    );
    expect(credits).toHaveLength(2);

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);

    expect(getCurrentPoint(getCurrentGame())?.possessions[0].actions.at(-1)).toMatchObject({
      kind: 'disc_pickup',
      player: august,
    });
    expect(getGameScore(getCurrentGame()!)).toEqual({ [homeSideId]: 0, [awaySideId]: 0 });
  });

  it.each([
    ['drop', { kind: 'drop', receiver: meves }],
    ['goal', { kind: 'goal', scorer: meves, onCaughtPass: true }],
  ] as const)(
    'keeps analytics valid when Red Zone was entered between the catch and its %s',
    (_name, intent) => {
      createGame();
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLines,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });
      useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
      const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_000);
      useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'pass', receiver: meves });
      nowSpy.mockReturnValue(2_000);
      useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(true);
      nowSpy.mockReturnValue(3_000);

      expect(useAdvancedTrackingStore.getState().recordCaptureIntent(intent).ok).toBe(true);
      nowSpy.mockRestore();

      expect(() => buildAnalyticsGame(getCurrentGame()!)).not.toThrow();
    },
  );

  it('rejects a drop by a holder who picked the disc up', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLines,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });

    expect(
      useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'drop', receiver: august }),
    ).toEqual({ ok: false, reason: 'no-caught-pass' });
    expect(getCurrentPoint(getCurrentGame())?.possessions[0].actions).toHaveLength(2);
  });

  it('refuses to mark a pull as dropped a second time', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().amendOpeningPullAsDropped(august);

    expect(() => useAdvancedTrackingStore.getState().amendOpeningPullAsDropped(meves)).toThrow(
      'Cannot mark the pull as dropped: the pull was already marked dropped.',
    );
    expect(getCurrentPoint(getCurrentGame())?.possessions[0].actions[0]).toMatchObject({
      result: 'dropped',
      receiver: august,
    });
  });

  it('undoing the pull removes the entire point', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    expect(getCurrentGame()?.points).toHaveLength(1);

    const didUndo = useAdvancedTrackingStore.getState().undoLastOperation();

    expect(didUndo).toBe(true);
    expect(getCurrentGame()?.points).toHaveLength(0);
  });

  it('undoing across a point boundary preserves the previous point lines and Red Zone', () => {
    createGame();

    const point1Lines = [{ sideId: homeSideId, participantIds: [august.participantId] }];
    const point2Lines = [{ sideId: homeSideId, participantIds: [meves.participantId] }];

    // Point 1: goal
    useAdvancedTrackingStore.getState().recordPull({
      lines: point1Lines,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
    useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(true);
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    // Point 2: pull recorded with different lines
    useAdvancedTrackingStore.getState().recordPull({
      lines: point2Lines,
      puller: untracked,
      result: 'inbound',
    });

    expect(getCurrentGame()?.points).toHaveLength(2);

    // Undo point 2's pull → removes point 2
    useAdvancedTrackingStore.getState().undoLastOperation();

    const game = getCurrentGame();
    expect(game?.points).toHaveLength(1);
    expect(game?.points[0].lines).toEqual(point1Lines);

    // Undo point 1's goal → point 1 back in progress
    useAdvancedTrackingStore.getState().undoLastOperation();
    const point = getCurrentPoint(getCurrentGame());
    expect(point?.possessions[0].actions.at(-1)?.kind).toBe('disc_pickup');
    expect(point?.possessions[0].redZone).toEqual({ enteredAt: expect.any(Number) });
  });

  it('keeps Red Zone timing accurate after a goal is undone and scored again', () => {
    const nowSpy = jest.spyOn(Date, 'now');
    createGame();
    nowSpy.mockReturnValue(1_000);
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLines,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    nowSpy.mockReturnValue(2_000);
    useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
    nowSpy.mockReturnValue(11_000);
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    nowSpy.mockReturnValue(21_000);
    useAdvancedTrackingStore.getState().undoLastOperation();
    nowSpy.mockReturnValue(26_000);
    useAdvancedTrackingStore.getState().setCurrentPossessionRedZone(true);
    nowSpy.mockReturnValue(31_000);
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    nowSpy.mockRestore();

    const game = getCurrentGame()!;
    const point = getCurrentPoint(game)!;
    expect(point.revivalPauses).toEqual([{ pausedAt: 11_000, resumedAt: 21_000 }]);
    expect(buildAnalyticsGame(game).possessions[0]).toMatchObject({
      redZoneEntryElapsedMs: 15_000,
      redZoneOutcomeDurationMs: 5_000,
    });
  });

  it('excludes the undo gap and a later stoppage from the point duration', () => {
    const nowSpy = jest.spyOn(Date, 'now');
    createGame();
    const store = useAdvancedTrackingStore.getState();
    nowSpy.mockReturnValue(1_000);
    store.recordPull({ lines: homeLines, puller: untracked, result: 'inbound' });
    nowSpy.mockReturnValue(2_000);
    store.recordPickup({ sideId: homeSideId, player: august });
    nowSpy.mockReturnValue(11_000);
    store.recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    nowSpy.mockReturnValue(21_000);
    store.undoLastOperation();
    nowSpy.mockReturnValue(23_000);
    store.recordThrow({ thrower: august, result: 'complete', toPlayer: meves });
    nowSpy.mockReturnValue(25_000);
    const timeoutId = store.recordStoppage({ reason: 'timeout', sideId: homeSideId });
    nowSpy.mockReturnValue(30_000);
    store.resumeStoppage(timeoutId);
    nowSpy.mockReturnValue(41_000);
    store.recordThrow({ thrower: meves, result: 'goal', toPlayer: august });
    nowSpy.mockRestore();

    expect(buildAnalyticsGame(getCurrentGame()!).points[0].durationMs).toBe(25_000);
  });

  it('resetCurrentGame removes the in-progress game from savedGames', () => {
    createGame();
    expect(useAdvancedTrackingStore.getState().currentGame).not.toBeNull();

    useAdvancedTrackingStore.getState().resetCurrentGame();
    const { currentGameId, currentGame } = useAdvancedTrackingStore.getState();

    expect(currentGameId).toBeNull();
    expect(currentGame).toBeNull();
  });

  it('deleteSavedGame clears currentGameId when deleting the active game', async () => {
    const gameId = createGame();
    await useAdvancedTrackingStore.getState().deleteSavedGame(gameId);
    const { currentGameId, currentGame } = useAdvancedTrackingStore.getState();

    expect(currentGameId).toBeNull();
    expect(currentGame).toBeNull();
  });

  it('finalizeGame throws if the game has not reached a valid game-over state', async () => {
    createGame();

    await expect(useAdvancedTrackingStore.getState().finalizeGame()).rejects.toThrow(
      'Cannot finalize game before it is over.',
    );
  });

  it('finishTerminatedGame clears the current game pointer without deleting the saved game', async () => {
    const gameId = createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    expect(useAdvancedTrackingStore.getState().undoStack.length).toBeGreaterThan(0);
    useAdvancedTrackingStore.setState((state) => {
      state.currentGame!.status = 'terminated';
      state.currentGame!.endReason = 'manual';
      state.currentGame!.updatedAt = Date.now();
    });
    await useAdvancedTrackingStore.getState().finishTerminatedGame();
    const { currentGameId, currentGame } = useAdvancedTrackingStore.getState();

    expect(currentGameId).toBeNull();
    expect(currentGame!.id).toBe(gameId);
    expect(currentGame!.status).toBe('terminated');
    expect(useAdvancedTrackingStore.getState().undoStack).toEqual([]);
    expect(upsertAdvancedGame).toHaveBeenCalledTimes(1);
  });

  describe.each(['final', 'terminated', 'manual'] as const)('%s Finish persistence', (mode) => {
    function arrangeFinish() {
      createGame(mode === 'final' ? 1 : 15);
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });
      useAdvancedTrackingStore.getState().recordThrow({
        thrower: august,
        result: 'goal',
        toPlayer: meves,
      });
      if (mode === 'terminated') {
        useAdvancedTrackingStore.setState((state) => {
          state.currentGame!.status = 'terminated';
          state.currentGame!.endReason = 'weather';
          state.currentGame!.updatedAt = Date.now();
        });
      }
      return () =>
        mode === 'final'
          ? useAdvancedTrackingStore.getState().finalizeGame()
          : useAdvancedTrackingStore
              .getState()
              .finishTerminatedGame(mode === 'manual' ? 'manual' : undefined);
    }

    it('preserves live state until the empty-history save succeeds', async () => {
      const finish = arrangeFinish();
      const before = useAdvancedTrackingStore.getState();
      let resolveSave!: (summary: ReturnType<typeof deriveAdvancedGameSummary>) => void;
      jest.mocked(upsertAdvancedGame).mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
      );
      jest.mocked(upsertAdvancedLiveSnapshot).mockClear();

      const finishing = finish();
      expect(useAdvancedTrackingStore.getState().currentGame).toBe(before.currentGame);
      expect(useAdvancedTrackingStore.getState().undoStack).toBe(before.undoStack);
      expect(useAdvancedTrackingStore.getState().currentGameId).toBe(before.currentGameId);
      expect(upsertAdvancedLiveSnapshot).not.toHaveBeenCalled();
      const savedGame = jest.mocked(upsertAdvancedGame).mock.calls.at(-1)![0];
      expect(savedGame.status).toBe(mode === 'final' ? 'final' : 'terminated');
      if (mode !== 'final')
        expect(savedGame.endReason).toBe(mode === 'manual' ? 'manual' : 'weather');

      resolveSave(deriveAdvancedGameSummary(savedGame));
      await finishing;
      expect(useAdvancedTrackingStore.getState().currentGameId).toBeNull();
      expect(useAdvancedTrackingStore.getState().undoStack).toEqual([]);
      expect(useAdvancedTrackingStore.getState().currentGame).toBe(savedGame);
      expect(upsertAdvancedLiveSnapshot).not.toHaveBeenCalled();
    });

    it('preserves history on failure and allows a successful retry', async () => {
      const finish = arrangeFinish();
      const before = useAdvancedTrackingStore.getState();
      jest.mocked(upsertAdvancedGame).mockRejectedValueOnce(new Error('save failed'));
      jest.mocked(upsertAdvancedLiveSnapshot).mockClear();

      await expect(finish()).rejects.toThrow('save failed');
      expect(useAdvancedTrackingStore.getState().currentGame).toBe(before.currentGame);
      expect(useAdvancedTrackingStore.getState().currentGameId).toBe(before.currentGameId);
      expect(useAdvancedTrackingStore.getState().undoStack).toBe(before.undoStack);
      expect(upsertAdvancedLiveSnapshot).not.toHaveBeenCalled();

      await finish();
      expect(useAdvancedTrackingStore.getState().currentGameId).toBeNull();
      expect(useAdvancedTrackingStore.getState().undoStack).toEqual([]);
    });

    it('can still undo the last goal after a failed save', async () => {
      const finish = arrangeFinish();
      jest.mocked(upsertAdvancedGame).mockRejectedValueOnce(new Error('save failed'));
      await expect(finish()).rejects.toThrow('save failed');
      expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);
      expect(getGameScore(getCurrentGame()!)[homeSideId]).toBe(0);
    });
  });

  it('updateGameMetadata replaces the metadata on the active game', async () => {
    createGame();
    await useAdvancedTrackingStore
      .getState()
      .updateGameMetadata({ title: 'Updated Title', location: 'Field A' });

    const game = getCurrentGame() as AdvancedTrackedGame;
    expect(game.metadata?.title).toBe('Updated Title');
    expect(game.metadata?.location).toBe('Field A');
  });

  it('corrects a completed current-game touch without changing score undo behavior', async () => {
    createGame();
    const casey = { refType: 'participant' as const, participantId: 'p-casey' };
    const initialGame = getCurrentGame()!;
    useAdvancedTrackingStore.setState({
      currentGame: {
        ...initialGame,
        participants: [...initialGame.participants, { id: casey.participantId, name: 'Casey' }],
      },
    });
    useAdvancedTrackingStore.getState().recordPull({
      lines: [
        {
          sideId: homeSideId,
          participantIds: [...homeLines[0].participantIds, casey.participantId],
        },
      ],
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    const gameBeforeCorrection = getCurrentGame()!;
    const point = gameBeforeCorrection.points[0];
    const possession = point.possessions[0];
    const action = possession.actions.at(-1)!;
    const undoStackBeforeCorrection = [...useAdvancedTrackingStore.getState().undoStack];
    jest.clearAllMocks();

    await useAdvancedTrackingStore.getState().correctCurrentTouch({
      pointId: point.id,
      possessionId: possession.id,
      touchId: `terminal-receiver:${action.id}`,
      participantId: casey.participantId,
    });

    expect(getCurrentGame()?.points[0].possessions[0].actions.at(-1)).toMatchObject({
      kind: 'throw',
      toPlayer: casey,
    });
    expect(useAdvancedTrackingStore.getState().undoStack).toEqual(undoStackBeforeCorrection);
    expect(upsertAdvancedLiveSnapshot).toHaveBeenCalledTimes(1);
    expect(upsertAdvancedLiveSnapshot).toHaveBeenCalledWith({
      game: getCurrentGame(),
      undoStack: useAdvancedTrackingStore.getState().undoStack,
    });

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);
    expect(getCurrentGame()?.points[0].possessions[0].actions.at(-1)?.kind).toBe('disc_pickup');
  });

  it('corrects a completed turnover atomically without adding an undo entry', async () => {
    createGame();
    const casey = { refType: 'participant' as const, participantId: 'p-casey' };
    const initialGame = getCurrentGame()!;
    useAdvancedTrackingStore.setState({
      currentGame: {
        ...initialGame,
        participants: [...initialGame.participants, { id: casey.participantId, name: 'Casey' }],
      },
    });
    useAdvancedTrackingStore.getState().recordPull({
      lines: [
        {
          sideId: homeSideId,
          participantIds: [august.participantId, meves.participantId, casey.participantId],
        },
      ],
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordThrow({
      thrower: august,
      result: 'complete',
      toPlayer: meves,
    });
    useAdvancedTrackingStore.getState().recordThrow({ thrower: meves, result: 'throwaway' });
    useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'anonymous-opponent-goal' });

    const gameBeforeCorrection = getCurrentGame()!;
    const point = gameBeforeCorrection.points[0];
    const possession = point.possessions[0];
    const turnover = possession.actions.at(-1)!;
    if (turnover.kind !== 'throw') throw new Error('Expected a turnover throw.');
    const undoStackBeforeCorrection = [...useAdvancedTrackingStore.getState().undoStack];
    jest.clearAllMocks();

    await useAdvancedTrackingStore.getState().correctCurrentTurnover({
      pointId: point.id,
      possessionId: possession.id,
      actionId: turnover.id,
      result: 'drop',
      throwerParticipantId: casey.participantId,
      receiverParticipantId: casey.participantId,
    });

    const correctedActions = getCurrentGame()?.points[0].possessions[0].actions;
    const correctedCompletion = correctedActions?.find(
      (action) => action.kind === 'throw' && action.result === 'complete',
    );
    const correctedTurnover = correctedActions?.find((action) => action.id === turnover.id);
    expect(correctedCompletion).toMatchObject({
      toPlayer: casey,
    });
    expect(correctedTurnover).toMatchObject({
      result: 'drop',
      thrower: casey,
      toPlayer: casey,
    });
    expect(useAdvancedTrackingStore.getState().undoStack).toEqual(undoStackBeforeCorrection);
    expect(upsertAdvancedLiveSnapshot).toHaveBeenCalledTimes(1);
    expect(upsertAdvancedLiveSnapshot).toHaveBeenCalledWith({
      game: getCurrentGame(),
      undoStack: useAdvancedTrackingStore.getState().undoStack,
    });
  });

  it('keeps metadata absent when creating a game without metadata', () => {
    useAdvancedTrackingStore.getState().createGame({
      focusSideId: homeSideId,
      initialReceivingSideId: homeSideId,
      sides: [
        { id: homeSideId, label: 'Home', sourceTeamId: 'focus-team', trackingMode: 'full-roster' },
        { id: awaySideId, label: 'Away', trackingMode: 'anonymous' },
      ],
      participants: [],
      format: { lineSize: DEFAULT_LINE_SIZE, gameTo: 15 },
    });

    expect(getCurrentGame()?.metadata).toBeUndefined();
  });

  it('normalizes private notes when updating active-game metadata', async () => {
    createGame();
    const oversizedNote = `  ${'n'.repeat(MAX_ADVANCED_GAME_NOTE_LENGTH + 20)}  `;

    await useAdvancedTrackingStore
      .getState()
      .updateGameMetadata({ title: 'Showcase Game', notes: oversizedNote });

    expect(getCurrentGame()?.metadata?.notes).toHaveLength(MAX_ADVANCED_GAME_NOTE_LENGTH);

    await useAdvancedTrackingStore
      .getState()
      .updateGameMetadata({ title: 'Showcase Game', notes: '   ' });

    expect(getCurrentGame()?.metadata).toEqual({ title: 'Showcase Game' });
    expect(getCurrentGame()?.metadata).not.toHaveProperty('notes');
  });

  it('persists a private point note through goal undo and removes it on blank save', async () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    const pointId = getCurrentGame()!.points[0].id;
    jest.clearAllMocks();

    await useAdvancedTrackingStore
      .getState()
      .updatePointNote({ pointId, note: '  Review the reset spacing.  ' });

    expect(getCurrentGame()?.points[0].note).toBe('Review the reset spacing.');
    expect(upsertAdvancedLiveSnapshot).toHaveBeenCalledTimes(1);

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);
    expect(getCurrentGame()?.points[0].note).toBe('Review the reset spacing.');
    expect(hasPointEnded(getCurrentGame()?.points[0] ?? null)).toBe(false);

    await useAdvancedTrackingStore.getState().updatePointNote({ pointId, note: '   ' });

    expect(getCurrentGame()?.points[0]).not.toHaveProperty('note');
  });

  it('derives halftime automatically when a side reaches halftimeAt', () => {
    createGame(1);

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    const game = getCurrentGame() as AdvancedTrackedGame;
    expect(game.gameTransitions).toHaveLength(1);
    expect(game.gameTransitions![0].transitionType).toBe('halftime');
    expect((game.gameTransitions![0] as { afterPointId: string }).afterPointId).toBe(
      game.points[0].id,
    );
  });

  it('undoing the halftime-triggering score removes the derived halftime transition', () => {
    createGame(1);

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    expect(getCurrentGame()?.gameTransitions?.some((t) => t.transitionType === 'halftime')).toBe(
      true,
    );

    useAdvancedTrackingStore.getState().undoLastOperation();

    expect(getCurrentGame()?.gameTransitions).toBeUndefined();
  });

  it('starts the second half early after the latest completed point', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    const didTrigger = useAdvancedTrackingStore.getState().triggerHalftimeEarly();

    const game = getCurrentGame() as AdvancedTrackedGame;
    expect(didTrigger).toBe(true);
    expect(useAdvancedTrackingStore.getState().isHalftimeBreakActive).toBe(true);
    expect(game.gameTransitions).toEqual([
      {
        id: expect.any(String),
        transitionType: 'halftime',
        afterPointId: game.points[0].id,
        triggeredEarly: true,
      },
    ]);
    expect(useAdvancedTrackingStore.getState().undoStack.at(-1)).toEqual({
      kind: 'halftime_early',
      pointId: game.points[0].id,
      transitionId: game.gameTransitions?.[0].id,
    });
  });

  it('does not start the second half early when halftime is disabled', () => {
    useAdvancedTrackingStore.getState().createGame({
      focusSideId: homeSideId,
      initialReceivingSideId: homeSideId,
      sides: [
        { id: homeSideId, label: 'Home', sourceTeamId: 'focus-team', trackingMode: 'full-roster' },
        { id: awaySideId, label: 'Away', trackingMode: 'anonymous' },
      ],
      participants: [
        { id: august.participantId, name: 'August' },
        { id: meves.participantId, name: 'Meves' },
      ],
      format: { lineSize: DEFAULT_LINE_SIZE, gameTo: 15, halftimeEnabled: false },
    });

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    const didTrigger = useAdvancedTrackingStore.getState().triggerHalftimeEarly();

    expect(didTrigger).toBe(false);
    expect(useAdvancedTrackingStore.getState().isHalftimeBreakActive).toBe(false);
    expect(getCurrentGame()?.gameTransitions).toBeUndefined();
  });

  it('undoes an early halftime marker without undoing the scoring point', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    expect(useAdvancedTrackingStore.getState().triggerHalftimeEarly()).toBe(true);

    const didUndo = useAdvancedTrackingStore.getState().undoLastOperation();

    expect(didUndo).toBe(true);
    expect(getCurrentGame()?.gameTransitions).toBeUndefined();
    expect(useAdvancedTrackingStore.getState().isHalftimeBreakActive).toBe(false);
    expect(hasPointEnded(getCurrentPoint(getCurrentGame()))).toBe(true);
  });

  it('can undo the scoring point after undoing early halftime', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    expect(useAdvancedTrackingStore.getState().triggerHalftimeEarly()).toBe(true);
    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);
    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);

    expect(getCurrentGame()?.gameTransitions).toBeUndefined();
    expect(hasPointEnded(getCurrentPoint(getCurrentGame()))).toBe(false);
  });

  it('preserves early halftime when later scoring re-syncs transitions', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    expect(useAdvancedTrackingStore.getState().triggerHalftimeEarly()).toBe(true);
    useAdvancedTrackingStore.getState().clearHalftimeBreak();

    const halftimePointId = getCurrentGame()?.points[0].id;

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: august,
      receiver: untracked,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: untracked, result: 'goal', toPlayer: untracked });

    expect(getCurrentGame()?.gameTransitions).toEqual([
      {
        id: expect.any(String),
        transitionType: 'halftime',
        afterPointId: halftimePointId,
        triggeredEarly: true,
      },
    ]);
  });

  it('does not start the second half early after a between-point timeout', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    useAdvancedTrackingStore.getState().recordBetweenPointTimeout({ sideId: homeSideId });

    const didTrigger = useAdvancedTrackingStore.getState().triggerHalftimeEarly();

    expect(didTrigger).toBe(false);
    expect(useAdvancedTrackingStore.getState().isHalftimeBreakActive).toBe(false);
    expect(getCurrentGame()?.gameTransitions).toBeUndefined();
  });

  it('re-derives halftime after undo and flips next-point receiving side correctly', () => {
    createGame();

    const scoreHomePoint = () => {
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });
      useAdvancedTrackingStore
        .getState()
        .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    };

    const scoreAwayPoint = () => {
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: august,
        receiver: untracked,
        result: 'inbound',
      });
      useAdvancedTrackingStore
        .getState()
        .recordThrow({ thrower: untracked, result: 'goal', toPlayer: untracked });
    };

    for (let pointIndex = 0; pointIndex < 7; pointIndex++) {
      scoreHomePoint();
      scoreAwayPoint();
    }

    scoreHomePoint(); // 8-7, halftime should be after this point

    let game = getCurrentGame() as AdvancedTrackedGame;
    expect(
      game.gameTransitions?.some((transition) => transition.transitionType === 'halftime'),
    ).toBe(true);
    expect(game.points).toHaveLength(15);

    useAdvancedTrackingStore.getState().undoLastOperation(); // undo 8-7 goal -> back to 7-7

    game = getCurrentGame() as AdvancedTrackedGame;
    expect(game.gameTransitions).toBeUndefined();
    expect(game.points).toHaveLength(15);
    expect(game.points[14].possessions[0].actions.at(-1)?.kind).toBe('disc_pickup');

    useAdvancedTrackingStore.getState().recordThrow({
      thrower: august,
      result: 'throwaway',
    });
    useAdvancedTrackingStore.getState().recordPickup({ sideId: awaySideId, player: untracked });
    useAdvancedTrackingStore.getState().recordThrow({
      thrower: untracked,
      result: 'goal',
      toPlayer: untracked,
    }); // 7-8, halftime should now be after this point

    game = getCurrentGame() as AdvancedTrackedGame;
    expect(game.gameTransitions).toHaveLength(1);
    expect(game.gameTransitions![0].transitionType).toBe('halftime');
    expect((game.gameTransitions![0] as { afterPointId: string }).afterPointId).toBe(
      game.points[14].id,
    );

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: august,
      receiver: untracked,
      result: 'inbound',
    });

    game = getCurrentGame() as AdvancedTrackedGame;
    expect(game.points).toHaveLength(16);
    expect(game.points[15].possessions[0].sideId).toBe(awaySideId);
    expect(game.points[15].possessions[0].actions[0]).toMatchObject({
      kind: 'pull',
      sideId: homeSideId,
      receivingSideId: awaySideId,
    });
  });

  describe('halftime disabled (halftimeEnabled: false)', () => {
    function createGameNoHalftime(gameTo = 15): string {
      return useAdvancedTrackingStore.getState().createGame({
        focusSideId: homeSideId,
        initialReceivingSideId: homeSideId,
        sides: [
          {
            id: homeSideId,
            label: 'Home',
            sourceTeamId: 'focus-team',
            trackingMode: 'full-roster',
          },
          { id: awaySideId, label: 'Away', trackingMode: 'anonymous' },
        ],
        participants: [
          { id: august.participantId, name: 'August' },
          { id: meves.participantId, name: 'Meves' },
        ],
        format: { lineSize: DEFAULT_LINE_SIZE, gameTo, halftimeEnabled: false },
      });
    }

    it('does not set halftimeAt on the stored game format', () => {
      createGameNoHalftime();
      const { currentGame } = useAdvancedTrackingStore.getState();
      expect(currentGame!.settings.format?.halftimeAt).toBeUndefined();
    });

    it('does not derive a halftime transition when a side reaches the would-be halftime score', () => {
      createGameNoHalftime(2); // gameTo 2 → would-be halftimeAt 1

      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });
      useAdvancedTrackingStore
        .getState()
        .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

      const game = getCurrentGame() as AdvancedTrackedGame;
      expect(game.gameTransitions).toBeUndefined();
    });

    it('keeps half: 1 for all points in analytics when halftime is disabled', () => {
      createGameNoHalftime(2);

      const scoreHomePoint = () => {
        useAdvancedTrackingStore.getState().recordPull({
          lines: homeLinesAugust,
          puller: untracked,
          receiver: august,
          result: 'inbound',
        });
        useAdvancedTrackingStore
          .getState()
          .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
      };

      scoreHomePoint(); // 1-0
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: august,
        result: 'inbound',
      });
      useAdvancedTrackingStore.getState().recordCaptureIntent({
        kind: 'anonymous-opponent-goal',
      });

      const game = getCurrentGame() as AdvancedTrackedGame;
      const analytics = buildAnalyticsGame(game);
      expect(analytics.points).toHaveLength(2);
      expect(analytics.points.every((p) => p.half === 1)).toBe(true);
    });

    it('does not flip receiving side after the would-be halftime score', () => {
      createGameNoHalftime(2);

      // Home receives first, scores — without halftime, home should pull next (not receive)
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });
      useAdvancedTrackingStore
        .getState()
        .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

      // Start next point — home scored so away receives (normal rotation, no halftime flip)
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: august,
        receiver: untracked,
        result: 'inbound',
      });

      const game = getCurrentGame() as AdvancedTrackedGame;
      const pt2 = game.points[1];
      expect(pt2.possessions[0].sideId).toBe(awaySideId);
      expect(pt2.possessions[0].actions[0]).toMatchObject({
        kind: 'pull',
        sideId: homeSideId,
        receivingSideId: awaySideId,
      });
    });
  });

  it('recordBetweenPointTimeout writes to transitionsAfter on the completed point', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    const transitionId = useAdvancedTrackingStore.getState().recordBetweenPointTimeout({
      sideId: homeSideId,
    });

    const point = getCurrentGame()!.points[0];
    expect(point.transitionsAfter).toEqual([
      {
        id: transitionId,
        transitionType: 'timeout',
        sideId: homeSideId,
        startedAt: expect.any(Number),
      },
    ]);
  });

  describe('between-point timeout cancel and undo', () => {
    const scoreHomePointAndCallTimeout = () => {
      createGame();
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });
      useAdvancedTrackingStore
        .getState()
        .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
      return useAdvancedTrackingStore.getState().recordBetweenPointTimeout({ sideId: homeSideId });
    };
    const homeTimeoutsUsed = () =>
      getSideTimeoutState(getCurrentGame()!, homeSideId).regularUsedInHalf;

    it('cancel removes the running timeout and gives the timeout back', () => {
      const transitionId = scoreHomePointAndCallTimeout();
      const undoStackBefore = useAdvancedTrackingStore.getState().undoStack;
      expect(homeTimeoutsUsed()).toBe(1);

      useAdvancedTrackingStore.getState().cancelBetweenPointTimeout(transitionId);

      expect(getCurrentGame()!.points[0].transitionsAfter).toBeUndefined();
      expect(homeTimeoutsUsed()).toBe(0);
      expect(useAdvancedTrackingStore.getState().undoStack).toEqual(undoStackBefore);
    });

    it('undo after End removes the goal and the point timeouts with it', () => {
      const transitionId = scoreHomePointAndCallTimeout();
      useAdvancedTrackingStore.getState().endBetweenPointTimeout(transitionId);

      expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);

      const point = getCurrentGame()!.points[0];
      expect(hasPointEnded(point)).toBe(false);
      expect(point.transitionsAfter).toBeUndefined();
      expect(homeTimeoutsUsed()).toBe(0);
    });
  });

  it('drops and reports an undo entry whose action is missing without changing the game', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    const validEntry = useAdvancedTrackingStore.getState().undoStack[0];
    useAdvancedTrackingStore.setState((state) => {
      state.undoStack.push({ ...undoEntryForTest(getCurrentGame()!), actionId: 'missing-action' });
    });
    const gameBefore = structuredClone(getCurrentGame());
    jest.spyOn(console, 'error').mockImplementation(() => {});

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(false);

    expect(getCurrentGame()).toEqual(gameBefore);
    expect(useAdvancedTrackingStore.getState().undoStack).toEqual([validEntry]);
    expect(captureException).toHaveBeenCalledWith(expect.any(Error), {
      tags: { area: 'advanced-undo' },
      extra: undefined,
    });
  });

  it('recordPull throws if a point is already in progress', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    expect(() =>
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: untracked,
        result: 'inbound',
      }),
    ).toThrow('Cannot record a pull while the current point is still in progress.');
  });

  it('recordThrow throws if the point has already ended', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    expect(() =>
      useAdvancedTrackingStore.getState().recordThrow({ thrower: meves, result: 'complete' }),
    ).toThrow('Capture rejected: point-over');
  });

  it('recordThrow throws if the possession has already ended via turnover', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordThrow({ thrower: august, result: 'throwaway' });

    expect(() =>
      useAdvancedTrackingStore.getState().recordThrow({ thrower: august, result: 'complete' }),
    ).toThrow('Capture rejected: holder-required');
  });

  it('recordStoppage adds a stoppage action to the current possession', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    const undoCountBefore = useAdvancedTrackingStore.getState().undoStack.length;

    const stoppageId = useAdvancedTrackingStore.getState().recordStoppage({
      reason: 'timeout',
      sideId: homeSideId,
    });

    const point = getCurrentPoint(getCurrentGame());
    const lastAction = point?.possessions[0].actions.at(-1);

    expect(lastAction?.kind).toBe('stoppage');
    expect(lastAction?.id).toBe(stoppageId);
    if (lastAction?.kind === 'stoppage') {
      expect(lastAction.reason).toBe('timeout');
      expect(lastAction.sideId).toBe(homeSideId);
      expect(lastAction.pausedAt).toBeDefined();
    }
    expect(useAdvancedTrackingStore.getState().undoStack).toHaveLength(undoCountBefore);
  });

  it('startGameClockPause records an active game-level delay outside stat undo', () => {
    const nowSpy = jest.spyOn(Date, 'now');
    nowSpy.mockReturnValue(1_000);
    createGame();

    nowSpy.mockReturnValue(2_000);
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    const undoCountBefore = useAdvancedTrackingStore.getState().undoStack.length;

    nowSpy.mockReturnValue(5_000);
    const pauseId = useAdvancedTrackingStore.getState().startGameClockPause('manual');

    const game = getCurrentGame();
    expect(game?.gameClockPauses).toEqual([
      {
        id: pauseId,
        reason: 'manual',
        pausedAt: 5_000,
        pointId: game?.points[0].id,
      },
    ]);
    expect(useAdvancedTrackingStore.getState().undoStack).toHaveLength(undoCountBefore);

    nowSpy.mockRestore();
  });

  describe('paused-play and timeout preconditions', () => {
    const startPoint = () =>
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });
    const scoreHomePoint = () => {
      startPoint();
      useAdvancedTrackingStore
        .getState()
        .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    };

    it('blocks a second between-point timeout while one is running', () => {
      createGame();
      scoreHomePoint();
      useAdvancedTrackingStore.getState().recordBetweenPointTimeout({ sideId: homeSideId });

      expect(() =>
        useAdvancedTrackingStore.getState().recordBetweenPointTimeout({ sideId: awaySideId }),
      ).toThrow('Cannot call a timeout: a timeout is already running.');
      expect(getCurrentGame()!.points[0].transitionsAfter).toHaveLength(1);
    });

    it('blocks a between-point timeout during the halftime break', () => {
      createGame(2);
      scoreHomePoint();
      expect(useAdvancedTrackingStore.getState().isHalftimeBreakActive).toBe(true);

      expect(() =>
        useAdvancedTrackingStore.getState().recordBetweenPointTimeout({ sideId: homeSideId }),
      ).toThrow('Cannot call a timeout: it is the halftime break.');
      expect(getCurrentGame()!.points[0].transitionsAfter).toBeUndefined();
    });

    it('blocks a timeout once the side has used its timeouts for the half', () => {
      createGame();
      startPoint();
      for (let index = 0; index < 2; index++) {
        const stoppageId = useAdvancedTrackingStore
          .getState()
          .recordStoppage({ reason: 'timeout', sideId: homeSideId });
        useAdvancedTrackingStore.getState().resumeStoppage(stoppageId);
      }

      expect(() =>
        useAdvancedTrackingStore
          .getState()
          .recordStoppage({ reason: 'timeout', sideId: homeSideId }),
      ).toThrow('Cannot call a timeout: the side has no timeouts left.');
    });

    const useOneTimeoutPlusFloater = () => {
      useAdvancedTrackingStore.setState((state) => {
        Object.assign(state.currentGame!.settings.format!, {
          timeoutsPerHalf: 1,
          floaterEnabled: true,
        });
      });
    };

    it('records the timeout after the regular ones as the floater mid-point', () => {
      createGame();
      useOneTimeoutPlusFloater();
      startPoint();
      for (let index = 0; index < 2; index++) {
        const stoppageId = useAdvancedTrackingStore
          .getState()
          .recordStoppage({ reason: 'timeout', sideId: homeSideId });
        useAdvancedTrackingStore.getState().resumeStoppage(stoppageId);
      }

      const timeouts = getCurrentGame()!
        .points[0].possessions.flatMap((possession) => possession.actions)
        .filter((action) => action.kind === 'stoppage');
      expect(timeouts.map((action) => action.isFloater === true)).toEqual([false, true]);
    });

    it('records the timeout after the regular ones as the floater between points', () => {
      createGame();
      useOneTimeoutPlusFloater();
      scoreHomePoint();
      const firstId = useAdvancedTrackingStore
        .getState()
        .recordBetweenPointTimeout({ sideId: homeSideId });
      useAdvancedTrackingStore.getState().endBetweenPointTimeout(firstId);
      useAdvancedTrackingStore.getState().recordBetweenPointTimeout({ sideId: homeSideId });

      const timeouts = getCurrentGame()!.points[0].transitionsAfter ?? [];
      expect(
        timeouts.map(
          (transition) => transition.transitionType === 'timeout' && transition.isFloater === true,
        ),
      ).toEqual([false, true]);
    });

    it('blocks a game-clock pause during a stoppage', () => {
      createGame();
      startPoint();
      useAdvancedTrackingStore.getState().recordStoppage({ reason: 'injury' });

      expect(() => useAdvancedTrackingStore.getState().startGameClockPause('manual')).toThrow(
        'Cannot pause the game clock: play is paused.',
      );
      expect(getCurrentGame()?.gameClockPauses).toBeUndefined();
    });

    it('rejects a voice pass after a timeout and still resumes the timeout', () => {
      createGame();
      startPoint();
      useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
      const timeoutId = useAdvancedTrackingStore
        .getState()
        .recordStoppage({ reason: 'timeout', sideId: awaySideId });
      const gameBefore = getCurrentGame();

      expect(
        useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'pass', receiver: meves }),
      ).toEqual({ ok: false, reason: 'play-paused' });
      expect(getCurrentGame()).toBe(gameBefore);

      useAdvancedTrackingStore.getState().resumeStoppage(timeoutId);
      expect(getCurrentPoint(getCurrentGame())?.possessions[0].actions.at(-1)).toMatchObject({
        id: timeoutId,
        resumedAt: expect.any(Number),
      });
    });

    it('rejects a capture during a game-clock pause', () => {
      createGame();
      startPoint();
      useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
      useAdvancedTrackingStore.getState().startGameClockPause('manual');

      expect(
        useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'throwaway' }),
      ).toEqual({ ok: false, reason: 'play-paused' });
    });

    it('blocks undo until an open stoppage is resumed', () => {
      createGame();
      startPoint();
      useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
      const stoppageId = useAdvancedTrackingStore.getState().recordStoppage({ reason: 'injury' });
      const gameBefore = getCurrentGame();

      expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(false);
      expect(getCurrentGame()).toBe(gameBefore);

      useAdvancedTrackingStore.getState().resumeStoppage(stoppageId);
      expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);
      expect(getCurrentPoint(getCurrentGame())?.possessions[0].actions).not.toContainEqual(
        expect.objectContaining({ kind: 'disc_pickup' }),
      );
    });

    it('ignores a repeated Resume tap on a game-clock pause', () => {
      createGame();
      startPoint();
      const pauseId = useAdvancedTrackingStore.getState().startGameClockPause('manual');
      useAdvancedTrackingStore.getState().resumeGameClockPause(pauseId);
      const gameBefore = getCurrentGame();

      useAdvancedTrackingStore.getState().resumeGameClockPause(pauseId);

      expect(getCurrentGame()).toBe(gameBefore);
    });
  });

  it('resumeGameClockPause completes the active delay without adding to stat undo', () => {
    const nowSpy = jest.spyOn(Date, 'now');
    nowSpy.mockReturnValue(1_000);
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    nowSpy.mockReturnValue(5_000);
    const pauseId = useAdvancedTrackingStore.getState().startGameClockPause('manual');
    const undoCountBefore = useAdvancedTrackingStore.getState().undoStack.length;

    nowSpy.mockReturnValue(15_000);
    useAdvancedTrackingStore.getState().resumeGameClockPause(pauseId);

    expect(getCurrentGame()?.gameClockPauses?.[0]).toMatchObject({
      id: pauseId,
      resumedAt: 15_000,
    });
    expect(useAdvancedTrackingStore.getState().undoStack).toHaveLength(undoCountBefore);

    nowSpy.mockRestore();
  });

  it('resumeStoppage does not add to the stat undo stack', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    const stoppageId = useAdvancedTrackingStore.getState().recordStoppage({ reason: 'injury' });
    const undoCountBefore = useAdvancedTrackingStore.getState().undoStack.length;
    useAdvancedTrackingStore.getState().resumeStoppage(stoppageId);

    const point = getCurrentPoint(getCurrentGame());
    const lastAction = point?.possessions[0].actions.at(-1);

    if (lastAction?.kind === 'stoppage') {
      expect(lastAction.resumedAt).toBeDefined();
    } else {
      fail('Expected last action to be a stoppage');
    }
    expect(useAdvancedTrackingStore.getState().undoStack).toHaveLength(undoCountBefore);
  });

  it('undo after an injury stoppage removes the last stat action and keeps the injury records', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLines,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore.getState().recordThrow({
      thrower: august,
      toPlayer: meves,
      result: 'complete',
    });

    const stoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
      sideId: homeSideId,
      changes: [
        {
          sideId: homeSideId,
          inIds: [],
          outIds: [meves.participantId],
        },
      ],
    });
    useAdvancedTrackingStore.getState().resumeStoppage(stoppageId);

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);

    const point = getCurrentPoint(getCurrentGame());
    expect(point?.subs).toHaveLength(1);
    expect(point?.possessions[0].actions.map((action) => action.kind)).toEqual([
      'pull',
      'disc_pickup',
      'stoppage',
    ]);
  });

  describe('undo that leaves a possession with only stoppages', () => {
    const regularTimeoutsUsed = (sideId: string) =>
      getSideTimeoutState(getCurrentGame()!, sideId).regularUsedInHalf;

    it('removes the point with its stoppage when the pull is undone after a pause', () => {
      createGame();
      const store = useAdvancedTrackingStore.getState();
      store.recordPull({ lines: homeLines, puller: untracked, result: 'inbound' });
      store.resumeStoppage(store.recordStoppage({ reason: 'manual_pause' }));

      expect(store.undoLastOperation()).toBe(true);

      expect(getCurrentGame()!.points).toEqual([]);
      expect(() => buildAnalyticsGame(getCurrentGame()!)).not.toThrow();
    });

    it('keeps a timeout while a play action remains and gives it back with the pull', () => {
      createGame();
      const store = useAdvancedTrackingStore.getState();
      store.recordPull({ lines: homeLinesAugust, puller: untracked, result: 'inbound' });
      store.recordPickup({ sideId: homeSideId, player: august });
      store.resumeStoppage(store.recordStoppage({ reason: 'timeout', sideId: homeSideId }));

      expect(store.undoLastOperation()).toBe(true);
      expect(getCurrentPoint(getCurrentGame())?.possessions[0].actions.map((a) => a.kind)).toEqual([
        'pull',
        'stoppage',
      ]);
      expect(regularTimeoutsUsed(homeSideId)).toBe(1);

      expect(store.undoLastOperation()).toBe(true);
      expect(getCurrentGame()!.points).toEqual([]);
      expect(regularTimeoutsUsed(homeSideId)).toBe(0);
    });

    it('moves a later possession timeout to the end of the turnover possession', () => {
      const nowSpy = jest.spyOn(Date, 'now');
      nowSpy.mockReturnValue(1_000);
      createGame();
      const store = useAdvancedTrackingStore.getState();
      store.recordPull({
        lines: homeLinesAugust,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });
      nowSpy.mockReturnValue(2_000);
      store.recordThrow({ thrower: august, result: 'throwaway' });
      nowSpy.mockReturnValue(3_000);
      store.recordPickup({ sideId: awaySideId, player: untracked });
      nowSpy.mockReturnValue(4_000);
      const timeoutId = store.recordStoppage({ reason: 'timeout', sideId: awaySideId });
      nowSpy.mockReturnValue(14_000);
      store.resumeStoppage(timeoutId);
      nowSpy.mockReturnValue(15_000);

      expect(store.undoLastOperation()).toBe(true);
      nowSpy.mockRestore();

      const point = getCurrentPoint(getCurrentGame())!;
      expect(point.possessions).toHaveLength(1);
      expect(point.possessions[0].actions.slice(-2)).toMatchObject([
        { kind: 'throw', result: 'throwaway' },
        { id: timeoutId, kind: 'stoppage', reason: 'timeout' },
      ]);
      expect(regularTimeoutsUsed(awaySideId)).toBe(1);
      expect(getActivePlayElapsedMsAt(getCurrentGame()!, point, 20_000)).toBe(9_000);
      expect(buildAnalyticsGame(getCurrentGame()!).possessions).toHaveLength(1);

      store.recordPickup({ sideId: awaySideId, player: untracked });
      expect(
        getCurrentPoint(getCurrentGame())!.possessions.map((possession) =>
          possession.actions.map((action) => action.kind),
        ),
      ).toEqual([['pull', 'disc_pickup', 'throw', 'stoppage'], ['disc_pickup']]);
    });

    it('keeps injury subs with a stoppage moved to the turnover possession', () => {
      createGame();
      const store = useAdvancedTrackingStore.getState();
      store.recordPull({
        lines: homeLines,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });
      store.recordThrow({ thrower: august, toPlayer: meves, result: 'complete' });
      store.recordThrow({ thrower: meves, result: 'throwaway' });
      store.recordPickup({ sideId: awaySideId, player: untracked });
      const stoppageId = store.recordInjurySubs({
        sideId: homeSideId,
        changes: [{ sideId: homeSideId, inIds: [], outIds: [meves.participantId] }],
      });
      store.resumeStoppage(stoppageId);
      expect(getCurrentPoint(getCurrentGame())?.subs).toHaveLength(1);

      expect(store.undoLastOperation()).toBe(true);

      const point = getCurrentPoint(getCurrentGame())!;
      expect(point.possessions).toHaveLength(1);
      expect(point.possessions[0].actions.at(-1)).toMatchObject({ id: stoppageId });
      expect(point.subs).toEqual([expect.objectContaining({ stoppageActionId: stoppageId })]);
      expect(() => buildAnalyticsGame(getCurrentGame()!)).not.toThrow();
    });
  });

  it('recordInjurySubs attaches a PointSub to the current point', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    const undoCountBefore = useAdvancedTrackingStore.getState().undoStack.length;
    const stoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
      sideId: homeSideId,
      changes: [
        {
          sideId: homeSideId,
          inIds: [meves.participantId],
          outIds: [august.participantId],
        },
      ],
    });

    const point = getCurrentPoint(getCurrentGame());
    expect(point?.subs).toHaveLength(1);
    expect(point?.subs![0].stoppageActionId).toBe(stoppageId);
    expect(point?.subs![0].inIds).toEqual([meves.participantId]);
    expect(point?.subs![0].outIds).toEqual([august.participantId]);
    expect(point?.subs![0].type).toBe('injury');
    expect(useAdvancedTrackingStore.getState().undoStack).toHaveLength(undoCountBefore);
  });

  it('recordInjurySubs appends multiple injury subs in the same point', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    const firstStoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
      sideId: homeSideId,
      changes: [
        {
          sideId: homeSideId,
          inIds: [meves.participantId],
          outIds: [august.participantId],
        },
      ],
    });
    useAdvancedTrackingStore.getState().resumeStoppage(firstStoppageId);

    const secondStoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
      sideId: homeSideId,
      changes: [
        {
          sideId: homeSideId,
          inIds: [august.participantId],
          outIds: [meves.participantId],
        },
      ],
    });

    const point = getCurrentPoint(getCurrentGame());
    expect(point?.subs).toHaveLength(2);
    expect(point?.subs?.map((sub) => sub.stoppageActionId)).toEqual([
      firstStoppageId,
      secondStoppageId,
    ]);
    expect(getActiveLineIds(point!, homeSideId)).toEqual([august.participantId]);
  });

  it('recordInjurySubs rejects duplicate side changes for one stoppage', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    expect(() =>
      useAdvancedTrackingStore.getState().recordInjurySubs({
        sideId: homeSideId,
        changes: [
          {
            sideId: homeSideId,
            inIds: [meves.participantId],
            outIds: [august.participantId],
          },
          {
            sideId: homeSideId,
            inIds: [meves.participantId],
            outIds: [august.participantId],
          },
        ],
      }),
    ).toThrow('Only one injury sub per side');
  });

  it('updateInjurySubs changes only subs linked to the active stoppage', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    const firstStoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
      sideId: homeSideId,
      changes: [
        {
          sideId: homeSideId,
          inIds: [meves.participantId],
          outIds: [august.participantId],
        },
      ],
    });
    useAdvancedTrackingStore.getState().resumeStoppage(firstStoppageId);

    const secondStoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
      sideId: homeSideId,
      changes: [
        {
          sideId: homeSideId,
          inIds: [august.participantId],
          outIds: [meves.participantId],
        },
      ],
    });

    useAdvancedTrackingStore.getState().updateInjurySubs({
      stoppageActionId: secondStoppageId,
      changes: [],
    });

    const point = getCurrentPoint(getCurrentGame());
    expect(point?.subs).toHaveLength(1);
    expect(point?.subs?.[0]).toMatchObject({
      stoppageActionId: firstStoppageId,
      inIds: [meves.participantId],
      outIds: [august.participantId],
    });
  });

  it('rejects updating an injury substitution after the point has ended', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    const stoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
      sideId: homeSideId,
      changes: [
        {
          sideId: homeSideId,
          inIds: [meves.participantId],
          outIds: [august.participantId],
        },
      ],
    });
    useAdvancedTrackingStore.getState().resumeStoppage(stoppageId);
    useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: meves });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: meves, toPlayer: august, result: 'goal' });

    expect(() =>
      useAdvancedTrackingStore.getState().updateInjurySubs({
        stoppageActionId: stoppageId,
        changes: [],
      }),
    ).toThrow('Cannot update an injury substitution after the point has ended.');
  });

  it('records valid substitutions for both tracked sides at one injury stoppage', () => {
    const { lightIds, darkIds, lightBenchId, darkBenchId } = createDualTrackedScrimmage();

    const stoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
      changes: [
        {
          sideId: homeSideId,
          inIds: [lightBenchId],
          outIds: [lightIds[0]],
        },
        {
          sideId: awaySideId,
          inIds: [darkBenchId],
          outIds: [darkIds[0]],
        },
      ],
    });

    const point = getCurrentPoint(getCurrentGame());
    expect(point?.subs).toHaveLength(2);
    expect(point?.subs?.every((sub) => sub.stoppageActionId === stoppageId)).toBe(true);
    expect(getActiveLineIds(point!, homeSideId)).toContain(lightBenchId);
    expect(getActiveLineIds(point!, awaySideId)).toContain(darkBenchId);
  });

  it('rejects moving a participant to the other side after a point starts', () => {
    const { lightIds, darkIds, lightBenchId } = createDualTrackedScrimmage();

    const firstStoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
      sideId: homeSideId,
      changes: [
        {
          sideId: homeSideId,
          inIds: [lightBenchId],
          outIds: [lightIds[0]],
        },
      ],
    });
    useAdvancedTrackingStore.getState().resumeStoppage(firstStoppageId);

    expect(() =>
      useAdvancedTrackingStore.getState().recordInjurySubs({
        sideId: awaySideId,
        changes: [
          {
            sideId: awaySideId,
            inIds: [lightIds[0]],
            outIds: [darkIds[0]],
          },
        ],
      }),
    ).toThrow('cannot change sides after a point has started');
  });

  it('cancelStoppage removes the active stoppage and linked sub', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    const stoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
      sideId: homeSideId,
      changes: [
        {
          sideId: homeSideId,
          inIds: [meves.participantId],
          outIds: [august.participantId],
        },
      ],
    });

    expect(getCurrentPoint(getCurrentGame())?.subs).toHaveLength(1);

    useAdvancedTrackingStore.getState().cancelStoppage(stoppageId);

    const point = getCurrentPoint(getCurrentGame());
    expect(point?.subs).toBeUndefined();
    expect(point?.possessions[0].actions.at(-1)?.kind).toBe('pull');
  });

  it('cancelStoppage removes a timeout stoppage without subs', () => {
    createGame();

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    const stoppageId = useAdvancedTrackingStore
      .getState()
      .recordStoppage({ reason: 'timeout', sideId: homeSideId });

    const pointBefore = getCurrentPoint(getCurrentGame());
    expect(pointBefore?.possessions[0].actions.at(-1)?.kind).toBe('stoppage');

    useAdvancedTrackingStore.getState().cancelStoppage(stoppageId);

    const pointAfter = getCurrentPoint(getCurrentGame());
    expect(pointAfter?.possessions[0].actions.at(-1)?.kind).toBe('pull');
  });

  it('ignores Cancel taps on a stoppage that was already resumed or cancelled', () => {
    createGame();
    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });

    const resumedId = useAdvancedTrackingStore.getState().recordStoppage({ reason: 'injury' });
    useAdvancedTrackingStore.getState().resumeStoppage(resumedId);
    const cancelledId = useAdvancedTrackingStore
      .getState()
      .recordStoppage({ reason: 'manual_pause' });
    useAdvancedTrackingStore.getState().cancelStoppage(cancelledId);
    const gameBefore = getCurrentGame();

    useAdvancedTrackingStore.getState().cancelStoppage(resumedId);
    useAdvancedTrackingStore.getState().cancelStoppage(cancelledId);
    useAdvancedTrackingStore.getState().resumeStoppage(cancelledId);

    expect(getCurrentGame()).toBe(gameBefore);
  });

  it('cancelStoppage throws when there is no active game', () => {
    expect(() => useAdvancedTrackingStore.getState().cancelStoppage('nonexistent')).toThrow(
      'No active game.',
    );
  });

  it('finalizeGame succeeds when the score reaches the effective gameTo target', async () => {
    createGame(1);

    useAdvancedTrackingStore.getState().recordPull({
      lines: homeLinesAugust,
      puller: untracked,
      receiver: august,
      result: 'inbound',
    });
    useAdvancedTrackingStore
      .getState()
      .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

    await useAdvancedTrackingStore.getState().finalizeGame();

    expect(useAdvancedTrackingStore.getState().currentGameId).toBeNull();
    expect(useAdvancedTrackingStore.getState().currentGame!.status).toBe('final');
  });

  describe('cap transition auto-recording', () => {
    beforeAll(() => {
      jest.useFakeTimers();
    });

    afterAll(() => {
      jest.useRealTimers();
    });

    beforeEach(() => {
      jest.setSystemTime(0);
      useSettingsStore.setState({ hardCapMins: 90, softCapMins: 20, advancedSoftCapAtMins: 70 });
    });

    function setupGameAndPull(formatOverrides: Partial<CreateAdvancedGameInput['format']> = {}) {
      useAdvancedTrackingStore.getState().createGame({
        focusSideId: homeSideId,
        initialReceivingSideId: homeSideId,
        sides: [
          {
            id: homeSideId,
            label: 'Home',
            sourceTeamId: 'focus-team',
            trackingMode: 'full-roster',
          },
          { id: awaySideId, label: 'Away', trackingMode: 'anonymous' },
        ],
        participants: [
          { id: august.participantId, name: 'August' },
          { id: meves.participantId, name: 'Meves' },
        ],
        format: {
          lineSize: DEFAULT_LINE_SIZE,
          gameTo: 15,
          softCapEnabled: true,
          hardCapEnabled: true,
          ...formatOverrides,
        },
      });
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });
    }

    function recordGoalAtElapsedMinutes(minutes: number) {
      jest.setSystemTime(minutes * 60_000);
      useAdvancedTrackingStore
        .getState()
        .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
    }

    function getCurrentGameTransitions() {
      return getCurrentGame()?.gameTransitions ?? [];
    }

    it('records soft_cap when a goal crosses the soft cap threshold', () => {
      setupGameAndPull();
      recordGoalAtElapsedMinutes(70);

      const transitions = getCurrentGameTransitions();
      expect(transitions).toHaveLength(1);
      expect(transitions[0]).toMatchObject({
        transitionType: 'soft_cap',
        afterPointId: getCurrentGame()!.points[0].id,
      });
    });

    it('records both caps when a goal crosses both thresholds', () => {
      setupGameAndPull();
      recordGoalAtElapsedMinutes(95);

      const transitions = getCurrentGameTransitions();
      expect(transitions).toHaveLength(2);
      expect(transitions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            transitionType: 'soft_cap',
            afterPointId: getCurrentGame()!.points[0].id,
          }),
          expect.objectContaining({
            transitionType: 'hard_cap',
            afterPointId: getCurrentGame()!.points[0].id,
          }),
        ]),
      );
    });

    it('records only soft_cap when soft cap is enabled and hard cap is disabled', () => {
      setupGameAndPull({ hardCapEnabled: false });
      recordGoalAtElapsedMinutes(95);

      expect(getCurrentGameTransitions().map((t) => t.transitionType)).toEqual(['soft_cap']);
    });

    it('records only hard_cap when hard cap is enabled and soft cap is disabled', () => {
      setupGameAndPull({ softCapEnabled: false });
      recordGoalAtElapsedMinutes(95);

      expect(getCurrentGameTransitions().map((t) => t.transitionType)).toEqual(['hard_cap']);
    });

    it('records no cap transitions when neither cap is enabled', () => {
      setupGameAndPull({
        softCapEnabled: false,
        hardCapEnabled: false,
      });
      recordGoalAtElapsedMinutes(95);

      expect(getCurrentGameTransitions()).toHaveLength(0);
    });

    it('does not record a cap before the threshold', () => {
      setupGameAndPull();
      recordGoalAtElapsedMinutes(60);

      expect(getCurrentGameTransitions()).toHaveLength(0);
    });

    it('does not record soft_cap from wall-clock time spent in a game clock pause', () => {
      setupGameAndPull();
      jest.setSystemTime(65 * 60_000);
      const pauseId = useAdvancedTrackingStore.getState().startGameClockPause('manual');
      jest.setSystemTime(75 * 60_000);
      useAdvancedTrackingStore.getState().resumeGameClockPause(pauseId);

      recordGoalAtElapsedMinutes(75);

      expect(getCurrentGameTransitions()).toHaveLength(0);
    });

    it('records soft_cap once adjusted game-clock time reaches the threshold after a pause', () => {
      setupGameAndPull();
      jest.setSystemTime(65 * 60_000);
      const pauseId = useAdvancedTrackingStore.getState().startGameClockPause('manual');
      jest.setSystemTime(75 * 60_000);
      useAdvancedTrackingStore.getState().resumeGameClockPause(pauseId);

      recordGoalAtElapsedMinutes(80);

      expect(getCurrentGameTransitions()).toEqual([
        expect.objectContaining({
          transitionType: 'soft_cap',
          afterPointId: getCurrentGame()!.points[0].id,
        }),
      ]);
    });

    it('is idempotent — a second goal does not re-add the same cap', () => {
      setupGameAndPull();
      recordGoalAtElapsedMinutes(70);

      jest.setSystemTime(71 * 60_000);
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });
      useAdvancedTrackingStore.getState().recordCaptureIntent({
        kind: 'anonymous-opponent-turnover',
      });
      useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'pickup', player: august });
      jest.setSystemTime(75 * 60_000);
      useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'goal', scorer: meves });

      const softCaps = getCurrentGameTransitions().filter((t) => t.transitionType === 'soft_cap');
      expect(softCaps).toHaveLength(1);
    });

    it('keeps the cap transition when the triggering goal is undone', () => {
      setupGameAndPull();
      recordGoalAtElapsedMinutes(70);
      expect(getCurrentGameTransitions()).toHaveLength(1);

      // Undo removes the goal but does not re-evaluate cap transitions
      // (syncCapTransitions is additive-only).
      expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);
      expect(getCurrentGame()?.points[0].possessions[0].actions.at(-1)?.kind).toBe('disc_pickup');
      expect(getCurrentGameTransitions()).toHaveLength(1);
      expect(getCurrentGameTransitions()[0]).toMatchObject({
        transitionType: 'soft_cap',
      });
    });

    it('recomputes effectiveGameTo dynamically when the scoring point after soft_cap is undone', () => {
      // Scenario: score is 5-4, timer at 71 min (past soft cap).
      // Home scores → 6-4. Undo goal. Away scores → 5-5.
      // getEffectiveGameTo reads the score THROUGH the soft_cap afterPointId,
      // so it recalculates based on the CURRENT state of that point.
      useAdvancedTrackingStore.getState().createGame({
        focusSideId: homeSideId,
        initialReceivingSideId: homeSideId,
        sides: [
          {
            id: homeSideId,
            label: 'Home',
            sourceTeamId: 'focus-team',
            trackingMode: 'full-roster',
          },
          { id: awaySideId, label: 'Away', trackingMode: 'anonymous' },
        ],
        participants: [
          { id: august.participantId, name: 'August' },
          { id: meves.participantId, name: 'Meves' },
        ],
        format: {
          lineSize: DEFAULT_LINE_SIZE,
          gameTo: 15,
          halftimeEnabled: false,
          softCapEnabled: true,
          hardCapEnabled: true,
        },
      });

      const scoreHomePoint = () => {
        useAdvancedTrackingStore.getState().recordPull({
          lines: homeLinesAugust,
          puller: untracked,
          receiver: august,
          result: 'inbound',
        });
        useAdvancedTrackingStore
          .getState()
          .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });
      };

      const scoreAwayPoint = () => {
        useAdvancedTrackingStore.getState().recordPull({
          lines: homeLinesAugust,
          puller: untracked,
          receiver: untracked,
          result: 'inbound',
        });
        useAdvancedTrackingStore
          .getState()
          .recordThrow({ thrower: untracked, result: 'goal', toPlayer: untracked });
      };

      // Build to 5-4 (home leads)
      for (let i = 0; i < 4; i++) {
        scoreHomePoint();
        scoreAwayPoint();
      }
      scoreHomePoint(); // 5-4

      // Soft-cap time: 71 minutes
      jest.setSystemTime(71 * 60_000);

      // Next point: away receives. Home gets a turnover and scores → 6-4.
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: untracked,
        receiver: untracked,
        result: 'inbound',
      });
      useAdvancedTrackingStore.getState().recordThrow({
        thrower: untracked,
        result: 'throwaway',
      });
      useAdvancedTrackingStore.getState().recordPickup({ sideId: homeSideId, player: august });
      useAdvancedTrackingStore
        .getState()
        .recordThrow({ thrower: august, result: 'goal', toPlayer: meves });

      let game = getCurrentGame()!;
      expect(getGameScore(game)).toEqual({ [homeSideId]: 6, [awaySideId]: 4 });
      expect(getEffectiveGameTo(game)).toBe(7); // 6 + 1

      // Undo the goal → back to 5-4, point is revived
      useAdvancedTrackingStore.getState().undoLastOperation();
      game = getCurrentGame()!;
      expect(getGameScore(game)).toEqual({ [homeSideId]: 5, [awaySideId]: 4 });
      expect(getEffectiveGameTo(game)).toBe(6); // 5 + 1

      // Home turns it over, away picks up and scores → 5-5
      useAdvancedTrackingStore.getState().recordThrow({ thrower: august, result: 'throwaway' });
      useAdvancedTrackingStore.getState().recordPickup({ sideId: awaySideId, player: untracked });
      useAdvancedTrackingStore
        .getState()
        .recordThrow({ thrower: untracked, result: 'goal', toPlayer: untracked });

      game = getCurrentGame()!;
      expect(getGameScore(game)).toEqual({ [homeSideId]: 5, [awaySideId]: 5 });
      // The soft_cap transition still points to the original (now away-scored) point,
      // so the effective target is based on the score THROUGH that point: 5-5.
      expect(getEffectiveGameTo(game)).toBe(6);
    });
  });

  describe('correctCurrentGamePointActiveLines', () => {
    it('rewrites the canonical line from the desired active lineup', () => {
      createGame();
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLines,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });

      useAdvancedTrackingStore.setState((state: AdvancedTrackingState) => {
        state.currentGame!.participants.push({ id: 'p-bench', name: 'Bench' });
      });
      const newIds = [august.participantId, 'p-bench'];
      void useAdvancedTrackingStore.getState().correctCurrentGamePointActiveLines({
        pointId: getCurrentPoint(getCurrentGame())!.id,
        activeLines: [{ sideId: homeSideId, participantIds: newIds }],
      });

      const point = getCurrentPoint(getCurrentGame());
      const homeLine = point?.lines.find((l) => l.sideId === homeSideId);
      expect(homeLine?.participantIds).toEqual(newIds);
    });

    it('rejects a live correction while a stoppage is active', () => {
      createGame();
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });
      useAdvancedTrackingStore.getState().recordStoppage({ reason: 'timeout', sideId: homeSideId });

      expect(() =>
        useAdvancedTrackingStore.getState().correctCurrentGamePointActiveLines({
          pointId: getCurrentPoint(getCurrentGame())!.id,
          activeLines: [
            {
              sideId: homeSideId,
              participantIds: [august.participantId, meves.participantId],
            },
          ],
        }),
      ).toThrow('Cannot correct the current line: play is paused.');
    });

    it('preserves injury subs when correcting both point lines', () => {
      const { lightIds, darkIds, lightBenchId, darkBenchId, lightCorrectionId, darkCorrectionId } =
        createDualTrackedScrimmage();
      const stoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
        changes: [
          {
            sideId: homeSideId,
            inIds: [lightBenchId],
            outIds: [lightIds[0]],
          },
          {
            sideId: awaySideId,
            inIds: [darkBenchId],
            outIds: [darkIds[0]],
          },
        ],
      });
      useAdvancedTrackingStore.getState().resumeStoppage(stoppageId);

      const pointBefore = getCurrentPoint(getCurrentGame());
      expect(pointBefore?.subs).toHaveLength(2);

      void useAdvancedTrackingStore.getState().correctCurrentGamePointActiveLines({
        pointId: getCurrentPoint(getCurrentGame())!.id,
        activeLines: [
          {
            sideId: homeSideId,
            participantIds: [lightBenchId, lightCorrectionId, ...lightIds.slice(2)],
          },
          {
            sideId: awaySideId,
            participantIds: [darkBenchId, darkCorrectionId, ...darkIds.slice(2)],
          },
        ],
      });

      expect(getCurrentPoint(getCurrentGame())?.subs).toHaveLength(2);
    });

    it('preserves injury subs while one side remains unchanged', () => {
      const { lightIds, lightBenchId, darkIds, darkBenchId, lightCorrectionId } =
        createDualTrackedScrimmage();
      const stoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
        changes: [
          {
            sideId: homeSideId,
            inIds: [lightBenchId],
            outIds: [lightIds[0]],
          },
          {
            sideId: awaySideId,
            inIds: [darkBenchId],
            outIds: [darkIds[0]],
          },
        ],
      });
      useAdvancedTrackingStore.getState().resumeStoppage(stoppageId);

      void useAdvancedTrackingStore.getState().correctCurrentGamePointActiveLines({
        pointId: getCurrentPoint(getCurrentGame())!.id,
        activeLines: [
          {
            sideId: homeSideId,
            participantIds: [lightBenchId, lightCorrectionId, ...lightIds.slice(2)],
          },
          {
            sideId: awaySideId,
            participantIds: [darkBenchId, ...darkIds.slice(1)],
          },
        ],
      });

      const point = getCurrentPoint(getCurrentGame());
      expect(point?.subs).toHaveLength(2);
      expect(point?.subs?.map((sub) => sub.sideId)).toEqual([homeSideId, awaySideId]);
    });

    it('atomically corrects both tracked active lines', () => {
      const { lightIds, darkIds, lightCorrectionId, darkCorrectionId } =
        createDualTrackedScrimmage();

      void useAdvancedTrackingStore.getState().correctCurrentGamePointActiveLines({
        pointId: getCurrentPoint(getCurrentGame())!.id,
        activeLines: [
          {
            sideId: homeSideId,
            participantIds: [lightIds[0], lightCorrectionId, ...lightIds.slice(2)],
          },
          {
            sideId: awaySideId,
            participantIds: [darkIds[0], darkCorrectionId, ...darkIds.slice(2)],
          },
        ],
      });

      const point = getCurrentPoint(getCurrentGame());
      expect(point?.lines.find((line) => line.sideId === homeSideId)?.participantIds).toContain(
        lightCorrectionId,
      );
      expect(point?.lines.find((line) => line.sideId === awaySideId)?.participantIds).toContain(
        darkCorrectionId,
      );
    });

    it('allows actionless players to swap tracked sides atomically', () => {
      const { lightIds, darkIds } = createDualTrackedScrimmage();

      void useAdvancedTrackingStore.getState().correctCurrentGamePointActiveLines({
        pointId: getCurrentPoint(getCurrentGame())!.id,
        activeLines: [
          {
            sideId: homeSideId,
            participantIds: [lightIds[0], darkIds[1], ...lightIds.slice(2)],
          },
          {
            sideId: awaySideId,
            participantIds: [darkIds[0], lightIds[1], ...darkIds.slice(2)],
          },
        ],
      });

      expect(getCurrentPoint(getCurrentGame())?.lines[0].participantIds).toContain(darkIds[1]);
      expect(getCurrentPoint(getCurrentGame())?.lines[1].participantIds).toContain(lightIds[1]);
    });

    it('rejects removing a participant who has recorded an action', () => {
      const { lightIds, darkIds, lightCorrectionId } = createDualTrackedScrimmage();

      expect(() =>
        useAdvancedTrackingStore.getState().correctCurrentGamePointActiveLines({
          pointId: getCurrentPoint(getCurrentGame())!.id,
          activeLines: [
            {
              sideId: homeSideId,
              participantIds: [lightCorrectionId, ...lightIds.slice(1)],
            },
            { sideId: awaySideId, participantIds: darkIds },
          ],
        }),
      ).toThrow(
        'Scrim Player 1 has recorded an action this point, so this correction cannot remove them from the active lineup at that time.',
      );
    });

    it('preserves an injury sub while correcting an unconstrained active player', () => {
      const { lightIds, darkIds, lightBenchId, lightCorrectionId } = createDualTrackedScrimmage();
      const stoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
        changes: [
          {
            sideId: homeSideId,
            inIds: [lightBenchId],
            outIds: [lightIds[1]],
          },
        ],
      });
      useAdvancedTrackingStore.getState().resumeStoppage(stoppageId);

      void useAdvancedTrackingStore.getState().correctCurrentGamePointActiveLines({
        pointId: getCurrentPoint(getCurrentGame())!.id,
        activeLines: [
          {
            sideId: homeSideId,
            participantIds: [lightIds[0], lightCorrectionId, ...lightIds.slice(3), lightBenchId],
          },
          { sideId: awaySideId, participantIds: darkIds },
        ],
      });

      const point = getCurrentPoint(getCurrentGame());
      expect(point?.subs).toHaveLength(1);
      expect(getActiveLineIds(point!, homeSideId)).toContain(lightCorrectionId);
    });

    it('preserves an injury sub when its incoming player records an action', () => {
      const { lightIds, darkIds, lightBenchId, lightCorrectionId } = createDualTrackedScrimmage();
      const stoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
        changes: [
          {
            sideId: homeSideId,
            inIds: [lightBenchId],
            outIds: [lightIds[1]],
          },
        ],
      });
      useAdvancedTrackingStore.getState().resumeStoppage(stoppageId);

      useAdvancedTrackingStore.setState((state: AdvancedTrackingState) => {
        state.currentGame!.points[0].possessions[0].actions.push({
          id: 'bench-pickup',
          kind: 'disc_pickup',
          sideId: homeSideId,
          player: { refType: 'participant', participantId: lightBenchId },
        });
      });

      void useAdvancedTrackingStore.getState().correctCurrentGamePointActiveLines({
        pointId: getCurrentPoint(getCurrentGame())!.id,
        activeLines: [
          {
            sideId: homeSideId,
            participantIds: [lightIds[0], lightCorrectionId, ...lightIds.slice(3), lightBenchId],
          },
          { sideId: awaySideId, participantIds: darkIds },
        ],
      });

      const point = getCurrentPoint(getCurrentGame());
      expect(point?.subs).toHaveLength(1);
      expect(getActiveLineIds(point!, homeSideId)).toContain(lightBenchId);
    });

    it('rejects removing a sub when that would orphan an action participant', () => {
      const { lightIds, darkIds, lightBenchId, lightCorrectionId } = createDualTrackedScrimmage();
      const stoppageId = useAdvancedTrackingStore.getState().recordInjurySubs({
        changes: [
          {
            sideId: homeSideId,
            inIds: [lightBenchId],
            outIds: [lightIds[1]],
          },
        ],
      });
      useAdvancedTrackingStore.getState().resumeStoppage(stoppageId);
      useAdvancedTrackingStore.setState((state: AdvancedTrackingState) => {
        state.currentGame!.points[0].possessions[0].actions.push({
          id: 'bench-pickup',
          kind: 'disc_pickup',
          sideId: homeSideId,
          player: { refType: 'participant', participantId: lightBenchId },
        });
      });

      expect(() =>
        useAdvancedTrackingStore.getState().correctCurrentGamePointActiveLines({
          pointId: getCurrentPoint(getCurrentGame())!.id,
          activeLines: [
            {
              sideId: homeSideId,
              participantIds: [lightIds[0], lightCorrectionId, ...lightIds.slice(2)],
            },
            { sideId: awaySideId, participantIds: darkIds },
          ],
        }),
      ).toThrow(
        'Scrim Player 15 entered through a recorded injury substitution and must remain active.',
      );
    });

    it('allows a completed point in the current game to use the same correction action', () => {
      createGame();
      useAdvancedTrackingStore.getState().recordPull({
        lines: homeLinesAugust,
        puller: untracked,
        receiver: august,
        result: 'inbound',
      });
      useAdvancedTrackingStore.getState().recordThrow({
        thrower: august,
        toPlayer: meves,
        result: 'goal',
      });

      const point = getCurrentPoint(getCurrentGame());
      expect(hasPointEnded(point)).toBe(true);

      expect(() =>
        useAdvancedTrackingStore.getState().correctCurrentGamePointActiveLines({
          pointId: getCurrentPoint(getCurrentGame())!.id,
          activeLines: [{ sideId: homeSideId, participantIds: [august.participantId] }],
        }),
      ).not.toThrow();
    });

    it('awaits persistence and leaves the undo stack unchanged', async () => {
      const { lightIds, darkIds, lightBenchId } = createDualTrackedScrimmage();
      const undoStackBefore = [...useAdvancedTrackingStore.getState().undoStack];

      await useAdvancedTrackingStore.getState().correctCurrentGamePointActiveLines({
        pointId: getCurrentPoint(getCurrentGame())!.id,
        activeLines: [
          {
            sideId: homeSideId,
            participantIds: [lightIds[0], lightBenchId, ...lightIds.slice(2)],
          },
          { sideId: awaySideId, participantIds: darkIds },
        ],
      });

      expect(useAdvancedTrackingStore.getState().undoStack).toEqual(undoStackBefore);
      const persistedGame =
        useSavedAdvancedGamesStore.getState().gamesById['dual-tracked-scrimmage'];
      expect(getActiveLineIds(persistedGame.points[0], homeSideId)).toContain(lightBenchId);
    });
  });
});
