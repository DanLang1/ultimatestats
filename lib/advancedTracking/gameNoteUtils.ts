import type { AdvancedTrackedGame, GameMetadata, TrackedPoint } from '@/lib/advancedTracking/types';
import { MAX_ADVANCED_GAME_NOTE_LENGTH } from '@/lib/constants';

function normalizeAdvancedGameNote(note: string): string | undefined {
  const trimmedNote = note.trim();
  if (trimmedNote.length === 0) return undefined;
  return trimmedNote.slice(0, MAX_ADVANCED_GAME_NOTE_LENGTH);
}

export function withAdvancedPointNote(point: TrackedPoint, note: string): TrackedPoint {
  const normalizedNote = normalizeAdvancedGameNote(note);
  const { note: _existingNote, ...pointWithoutNote } = point;
  return normalizedNote === undefined
    ? pointWithoutNote
    : { ...pointWithoutNote, note: normalizedNote };
}

/** Sets, or clears when blank, a point's note on a live game draft. */
export function applyPointNote(game: AdvancedTrackedGame, pointId: string, note: string): void {
  const pointIndex = game.points.findIndex((candidate) => candidate.id === pointId);
  if (pointIndex === -1) throw new Error(`Point "${pointId}" was not found.`);
  game.points[pointIndex] = withAdvancedPointNote(game.points[pointIndex], note);
}

export function withAdvancedGameNote(
  metadata: GameMetadata | undefined,
  note?: string,
): GameMetadata | undefined {
  const { notes: _existingNote, ...metadataWithoutNote } = metadata ?? {};
  const normalizedNote = note === undefined ? undefined : normalizeAdvancedGameNote(note);

  if (normalizedNote === undefined) {
    return Object.keys(metadataWithoutNote).length > 0 ? metadataWithoutNote : undefined;
  }

  return { ...metadataWithoutNote, notes: normalizedNote };
}

export function advancedGameHasNotes(game: AdvancedTrackedGame): boolean {
  return (
    game.metadata?.notes !== undefined || game.points.some((point) => point.note !== undefined)
  );
}

/**
 * Advanced-game notes are private unless the sender opts in to sharing them. Showcase copies never
 * include notes.
 */
export function withoutAdvancedPrivateNotes(game: AdvancedTrackedGame): AdvancedTrackedGame {
  let sharedMetadata = game.metadata;
  if (game.metadata != null && 'notes' in game.metadata) {
    const { notes: _privateNote, ...metadataWithoutNote } = game.metadata;
    sharedMetadata = Object.keys(metadataWithoutNote).length > 0 ? metadataWithoutNote : undefined;
  }

  const hasPointNote = game.points.some((point) => 'note' in point);
  const pointsWithoutNotes = hasPointNote
    ? game.points.map((point) => {
        if (!('note' in point)) return point;
        const { note: _privateNote, ...pointWithoutNote } = point;
        return pointWithoutNote;
      })
    : game.points;

  if (sharedMetadata === game.metadata && pointsWithoutNotes === game.points) return game;

  return {
    ...game,
    metadata: sharedMetadata,
    points: pointsWithoutNotes,
  };
}

/**
 * Applies the local copy's game and point notes to an imported game that was shared without notes,
 * so updating a game from a share does not erase notes the recipient wrote. Notes on points the
 * imported game no longer has are dropped with those points.
 */
export function withLocalAdvancedNotes(
  importedGame: AdvancedTrackedGame,
  localGame: AdvancedTrackedGame,
): AdvancedTrackedGame {
  const localPointNotes = new Map<string, string>();
  for (const point of localGame.points) {
    if (point.note !== undefined) localPointNotes.set(point.id, point.note);
  }

  return {
    ...importedGame,
    metadata: withAdvancedGameNote(importedGame.metadata, localGame.metadata?.notes),
    points: importedGame.points.map((point) => {
      const localNote = localPointNotes.get(point.id);
      return localNote === undefined ? point : { ...point, note: localNote };
    }),
  };
}

/** Trims shared notes and drops blank ones, as local note edits do. */
export function withNormalizedAdvancedNotes(game: AdvancedTrackedGame): AdvancedTrackedGame {
  return {
    ...game,
    metadata: withAdvancedGameNote(game.metadata, game.metadata?.notes),
    points: game.points.map((point) =>
      point.note === undefined ? point : withAdvancedPointNote(point, point.note),
    ),
  };
}
