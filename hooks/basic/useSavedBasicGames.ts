import { SavedGame } from '@/lib/storage/types';
import {
  useSavedBasicGamesStore,
  useTrackedSavedBasicGamesStore,
} from '@/store/basic/savedGamesStore';

export function useSavedBasicGames(): SavedGame[] {
  const { savedGames } = useTrackedSavedBasicGamesStore();
  return savedGames;
}

/** The saved basic game with this id, or undefined when the id is missing or matches no game. */
export function useSavedBasicGame(gameId: string | null | undefined): SavedGame | undefined {
  return useSavedBasicGamesStore((state) => state.savedGames.find((game) => game.id === gameId));
}
