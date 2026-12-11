import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';

import {
  canCorrectAdvancedPointFromTimeline,
  correctAdvancedPointActiveLines,
  type CorrectAdvancedPointActiveLinesInput,
} from '@/lib/advancedTracking/advancedPointLineCorrectionUtils';
import {
  correctAdvancedTouch,
  type CorrectAdvancedTouchInput,
} from '@/lib/advancedTracking/advancedTouchCorrectionUtils';
import {
  correctAdvancedTurnover,
  type CorrectAdvancedTurnoverInput,
} from '@/lib/advancedTracking/advancedTurnoverCorrectionUtils';
import { withAdvancedPointNote } from '@/lib/advancedTracking/gameNoteUtils';
import { migrateAdvancedTrackedGame } from '@/lib/advancedTracking/migrations';
import type { AdvancedGameHistorySnapshot } from '@/lib/advancedTracking/persistenceTypes';
import {
  deleteAdvancedGameRecord,
  loadAdvancedGame,
  loadAdvancedGameHistorySnapshot,
  loadAdvancedGameSummaries,
  upsertAdvancedGame,
  upsertAdvancedLiveSnapshot,
} from '@/lib/advancedTracking/storage';
import type { AdvancedGameSummary } from '@/lib/advancedTracking/summary';
import { compareAdvancedGameSummaries } from '@/lib/advancedTracking/summary';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { createTrackedStoreHook } from '@/store/createTrackedStoreHook';

type SavedAdvancedGamesState = {
  summaries: AdvancedGameSummary[];
  summariesLoaded: boolean;
  gamesById: Record<string, AdvancedTrackedGame>;
  loadSummaries: () => Promise<AdvancedGameSummary[]>;
  loadGame: (gameId: string) => Promise<AdvancedTrackedGame | null>;
  loadActiveGameSnapshot: (gameId: string) => Promise<AdvancedGameHistorySnapshot | null>;
  loadGames: (gameIds: string[]) => Promise<AdvancedTrackedGame[]>;
  saveGame: (
    game: AdvancedTrackedGame,
    options?: SaveAdvancedGameOptions,
  ) => Promise<AdvancedGameSummary>;
  saveLiveSnapshot: (snapshot: AdvancedGameHistorySnapshot) => Promise<AdvancedGameSummary>;
  correctTouch: (gameId: string, input: CorrectAdvancedTouchInput) => Promise<AdvancedTrackedGame>;
  correctTurnover: (
    gameId: string,
    input: CorrectAdvancedTurnoverInput,
  ) => Promise<AdvancedTrackedGame>;
  correctPointActiveLines: (
    gameId: string,
    input: CorrectAdvancedPointActiveLinesInput,
  ) => Promise<AdvancedTrackedGame>;
  updatePointNote: (gameId: string, pointId: string, note: string) => Promise<AdvancedTrackedGame>;
  deleteGame: (gameId: string) => Promise<void>;
};

type SaveAdvancedGameOptions = {
  touchUpdatedAt?: boolean;
};

let summariesLoadPromise: Promise<AdvancedGameSummary[]> | null = null;
const gameLoadPromises = new Map<string, Promise<AdvancedTrackedGame | null>>();

function upsertSummary(
  summaries: AdvancedGameSummary[],
  summary: AdvancedGameSummary,
): AdvancedGameSummary[] {
  const next = summaries.filter((candidate) => candidate.id !== summary.id);
  next.push(summary);
  return next.sort(compareAdvancedGameSummaries);
}

export const useSavedAdvancedGamesStore = create<SavedAdvancedGamesState>()(
  immer((set, get) => ({
    summaries: [],
    summariesLoaded: false,
    gamesById: {},

    loadSummaries: async () => {
      if (get().summariesLoaded) {
        return get().summaries;
      }

      if (summariesLoadPromise == null) {
        summariesLoadPromise = loadAdvancedGameSummaries()
          .then((summaries) => {
            set((state) => {
              state.summaries = summaries;
              state.summariesLoaded = true;
            });
            return summaries;
          })
          .finally(() => {
            summariesLoadPromise = null;
          });
      }

      return summariesLoadPromise;
    },

    loadGame: async (gameId) => {
      const cachedGame = get().gamesById[gameId];
      if (cachedGame != null) {
        return cachedGame;
      }

      let loadPromise = gameLoadPromises.get(gameId);
      if (loadPromise == null) {
        loadPromise = loadAdvancedGame(gameId)
          .then((game) => {
            if (game != null) {
              set((state) => {
                state.gamesById[game.id] = game;
              });
            }
            return game;
          })
          .finally(() => {
            gameLoadPromises.delete(gameId);
          });
        gameLoadPromises.set(gameId, loadPromise);
      }

      return loadPromise;
    },

    // Active-game recovery always reads the game and its undo history together from SQLite rather
    // than the gamesById cache, so it cannot pair a cached game with history from another row state.
    loadActiveGameSnapshot: async (gameId) => {
      const cachedGameAtStart = get().gamesById[gameId];
      const snapshot = await loadAdvancedGameHistorySnapshot(gameId);
      if (snapshot != null && get().gamesById[gameId] === cachedGameAtStart) {
        set((state) => {
          state.gamesById[gameId] = snapshot.game;
        });
      }
      return snapshot;
    },

    loadGames: async (gameIds) => {
      const uniqueIds = [...new Set(gameIds)];
      await Promise.all(uniqueIds.map((gameId) => get().loadGame(gameId)));

      const nextGamesById = get().gamesById;
      return uniqueIds
        .map((gameId) => nextGamesById[gameId])
        .filter((game): game is AdvancedTrackedGame => game != null);
    },

    saveGame: async (game, options) => {
      const migratedGame = migrateAdvancedTrackedGame(game);
      const gameToSave = options?.touchUpdatedAt
        ? { ...migratedGame, updatedAt: Date.now() }
        : migratedGame;
      const summary = await upsertAdvancedGame(gameToSave);
      set((state) => {
        if (state.summariesLoaded) {
          state.summaries = upsertSummary(state.summaries, summary);
        }
        state.gamesById[gameToSave.id] = gameToSave;
      });
      return summary;
    },

    saveLiveSnapshot: async (snapshot) => {
      const game = migrateAdvancedTrackedGame(snapshot.game);
      const migratedSnapshot = { game, undoStack: snapshot.undoStack };
      const summary = await upsertAdvancedLiveSnapshot(migratedSnapshot);
      set((state) => {
        if (state.summariesLoaded) {
          state.summaries = upsertSummary(state.summaries, summary);
        }
        state.gamesById[game.id] = game;
      });
      return summary;
    },

    correctTouch: async (gameId, input) => {
      const game = await get().loadGame(gameId);
      if (game == null) {
        throw new Error(`Advanced game "${gameId}" was not found.`);
      }

      const correctedGame = correctAdvancedTouch(game, input);
      await get().saveGame(correctedGame);
      return correctedGame;
    },

    correctTurnover: async (gameId, input) => {
      const game = await get().loadGame(gameId);
      if (game == null) {
        throw new Error(`Advanced game "${gameId}" was not found.`);
      }

      const correctedGame = correctAdvancedTurnover(game, input);
      await get().saveGame(correctedGame);
      return correctedGame;
    },

    correctPointActiveLines: async (gameId, input) => {
      const game = await get().loadGame(gameId);
      if (game == null) {
        throw new Error(`Advanced game "${gameId}" was not found.`);
      }
      const point = game.points.find((candidate) => candidate.id === input.pointId);
      if (point == null) {
        throw new Error(`Point "${input.pointId}" was not found in advanced game "${game.id}".`);
      }
      if (!canCorrectAdvancedPointFromTimeline(game, point)) {
        throw new Error('This point does not have a final lineup correction boundary.');
      }

      const correctedGame = correctAdvancedPointActiveLines(game, input);
      await get().saveGame(correctedGame);
      return correctedGame;
    },

    updatePointNote: async (gameId, pointId, note) => {
      const game = await get().loadGame(gameId);
      if (game == null) throw new Error(`Advanced game "${gameId}" was not found.`);
      const point = game.points.find((candidate) => candidate.id === pointId);
      if (point == null) throw new Error(`Point "${pointId}" was not found.`);
      const updatedGame: AdvancedTrackedGame = {
        ...game,
        points: game.points.map((candidate) =>
          candidate.id === pointId ? withAdvancedPointNote(candidate, note) : candidate,
        ),
        updatedAt: Date.now(),
      };
      await get().saveGame(updatedGame);
      return updatedGame;
    },

    deleteGame: async (gameId) => {
      await deleteAdvancedGameRecord(gameId);
      set((state) => {
        if (state.summariesLoaded) {
          state.summaries = state.summaries.filter((summary) => summary.id !== gameId);
        }
        delete state.gamesById[gameId];
      });
    },
  })),
);

export const useTrackedSavedAdvancedGamesStore = createTrackedStoreHook(useSavedAdvancedGamesStore);
