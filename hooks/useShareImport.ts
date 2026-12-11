import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { useAdvancedGameSummaries } from '@/hooks/advancedTracking/useAdvancedGameQueries';
import { useSavedBasicGames } from '@/hooks/basic/useSavedBasicGames';
import type { AdvancedGameSummary } from '@/lib/advancedTracking/summary';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import {
  fetchPayload,
  InvalidSharePayloadError,
  SharedPayload,
  SharePayloadNotFoundError,
} from '@/lib/sharing';
import { SavedGame, SavedTeam } from '@/lib/storage';
import { supabase } from '@/lib/supabase';
import { useTeamStore } from '@/store/teamStore';

type GamePayload = Extract<SharedPayload, { type: 'game' }>;
type AdvancedGamePayload = Extract<SharedPayload, { type: 'advanced-game' }>;
type TeamPayload = Extract<SharedPayload, { type: 'team' }>;
type GamesPayload = Extract<SharedPayload, { type: 'games' }>;
type AdvancedGamesPayload = Extract<SharedPayload, { type: 'advanced-games' }>;

export type ShareImportState =
  | { status: 'preview-game'; payload: GamePayload; isUpdate: boolean }
  | { status: 'preview-advanced-game'; payload: AdvancedGamePayload; isUpdate: boolean }
  | { status: 'preview-team'; payload: TeamPayload }
  | { status: 'preview-games'; payload: GamesPayload; games: SavedGame[]; updateCount: number }
  | {
      status: 'preview-advanced-games';
      payload: AdvancedGamesPayload;
      games: AdvancedTrackedGame[];
      updateCount: number;
    }
  | { status: 'team-exists'; payload: TeamPayload; existingTeam: SavedTeam }
  | { status: 'error'; message: string }
  | { status: 'done'; type: 'game'; gameId: string }
  | { status: 'done'; type: 'advanced-game'; gameId: string }
  | { status: 'done'; type: 'team' }
  | { status: 'done'; type: 'games' | 'advanced-games'; count: number };

function deriveImportState(
  payload: SharedPayload,
  savedGames: SavedGame[],
  advancedGameSummaries: AdvancedGameSummary[],
  savedTeams: SavedTeam[],
): ShareImportState {
  if (payload.type === 'game') {
    const isUpdate = savedGames.some((g) => g.id === payload.data.id);
    return { status: 'preview-game', payload, isUpdate };
  }

  if (payload.type === 'advanced-game') {
    const isUpdate = advancedGameSummaries.some((g) => g.id === payload.data.id);
    return { status: 'preview-advanced-game', payload, isUpdate };
  }

  if (payload.type === 'advanced-games') {
    const existingIds = new Set(advancedGameSummaries.map((g) => g.id));
    const updateCount = payload.data.filter((g) => existingIds.has(g.id)).length;
    return { status: 'preview-advanced-games', payload, games: payload.data, updateCount };
  }

  if (payload.type === 'team') {
    const existing = savedTeams.find((t) => t.id === payload.data.id);
    if (existing) {
      return { status: 'team-exists', payload, existingTeam: existing };
    }
    return { status: 'preview-team', payload };
  }

  const existingIds = new Set(savedGames.map((g) => g.id));
  const updateCount = payload.data.filter((g) => existingIds.has(g.id)).length;
  return { status: 'preview-games', payload, games: payload.data, updateCount };
}

function getShareImportErrorMessage(error: Error): string {
  if (error instanceof SharePayloadNotFoundError) {
    return 'This share link was not found. It may have been removed or mistyped.';
  }
  if (error instanceof InvalidSharePayloadError) {
    if (error.reason === 'newer-version') {
      return 'This was shared from a newer version of U-Stat. Update the app to import it.';
    }
    if (error.reason === 'exceeds-limit') {
      return 'This shared data is larger than the app can import.';
    }
    return 'This shared data is invalid or incomplete and cannot be imported.';
  }
  return 'Could not load shared data. Please try again later.';
}

function isExpectedShareImportError(error: Error): boolean {
  return (
    error instanceof SharePayloadNotFoundError ||
    (error instanceof InvalidSharePayloadError && error.reason === 'newer-version')
  );
}

export function useShareImport(shareId: string | undefined) {
  const teams = useTeamStore((state) => state.teams);
  const savedGames = useSavedBasicGames();
  const { data: advancedGameSummaries } = useAdvancedGameSummaries();
  // Only set after a user action (import confirmed/cancelled) to override the derived state
  const [doneState, setDoneState] = useState<ShareImportState | null>(null);

  const query = useQuery({
    queryKey: ['sharePayload', shareId],
    queryFn: async () => {
      if (!shareId) throw new Error('Share import query ran without a shareId');
      const payload = await fetchPayload(shareId);
      // .then() required — Supabase builder is lazy; request only fires when consumed
      supabase.rpc('increment_view_count', { share_id: shareId }).then(() => {});
      return payload;
    },
    enabled: !!shareId,
    meta: { isExpectedError: isExpectedShareImportError },
  });

  let importState: ShareImportState | null = null;
  if (doneState) {
    importState = doneState;
  } else if (query.isError) {
    importState = { status: 'error', message: getShareImportErrorMessage(query.error) };
  } else if (query.data) {
    importState = deriveImportState(query.data, savedGames, advancedGameSummaries, teams);
  }

  return { isPending: query.isPending, importState, setImportState: setDoneState };
}
