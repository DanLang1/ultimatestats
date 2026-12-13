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

/**
 * A point-in-time copy shared by link: an import is independent of the sender's data, not sync.
 *
 * Adding or renaming a `type` is a coordinated change: the share route `app/s/[kind]/[shareId].tsx`,
 * the universal links in `app.config.js`, `validatePayload`, and in `backend/` the `payloadTypes`
 * list in `internal/shares/service.go` and the `shared_payloads.type` check constraint (a migration).
 */
export type SharedPayload =
  | (SharedPayloadBase & { type: 'game'; data: SavedGame })
  | (SharedPayloadBase & AdvancedNotesFlag & { type: 'advanced-game'; data: AdvancedTrackedGame })
  | (SharedPayloadBase &
      AdvancedNotesFlag & { type: 'advanced-games'; data: AdvancedTrackedGame[] })
  | (SharedPayloadBase & { type: 'team'; data: SavedTeam })
  | (SharedPayloadBase & { type: 'games'; data: SavedGame[] });
