import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import type { LinePreset, SavedGame, SavedTeam } from '@/lib/storage/types';

type SharedPayloadBase = {
  appVersion: string;
  schemaVersion: number;
  sharedAt: number;
  presets?: LinePreset[];
};

/**
 * Whether the sender chose to share game and point notes. Payloads from app versions before note
 * sharing have no flag and are read as `false`.
 */
type AdvancedNotesFlag = {
  includesNotes: boolean;
};

export type SharedPayload =
  | (SharedPayloadBase & { type: 'game'; data: SavedGame })
  | (SharedPayloadBase & AdvancedNotesFlag & { type: 'advanced-game'; data: AdvancedTrackedGame })
  | (SharedPayloadBase &
      AdvancedNotesFlag & { type: 'advanced-games'; data: AdvancedTrackedGame[] })
  | (SharedPayloadBase & { type: 'team'; data: SavedTeam })
  | (SharedPayloadBase & { type: 'games'; data: SavedGame[] });
