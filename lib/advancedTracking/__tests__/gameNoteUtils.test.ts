import {
  advancedGameHasNotes,
  withAdvancedGameNote,
  withLocalAdvancedNotes,
  withAdvancedPointNote,
  withoutAdvancedPrivateNotes,
} from '@/lib/advancedTracking/gameNoteUtils';
import type { AdvancedTrackedGame, TrackedPoint } from '@/lib/advancedTracking/types';

const point: TrackedPoint = { id: 'point-1', lines: [], possessions: [] };

describe('withAdvancedGameNote', () => {
  it('keeps absent metadata absent when no note is provided', () => {
    expect(withAdvancedGameNote(undefined, undefined)).toBeUndefined();
  });

  it('omits the note key when a note is blank', () => {
    const metadata = withAdvancedGameNote(
      { title: 'Showcase Game', notes: 'Previous note' },
      '   ',
    );

    expect(metadata).toEqual({ title: 'Showcase Game' });
    expect(metadata).not.toHaveProperty('notes');
  });
});

describe('point notes', () => {
  it('normalizes and removes point notes without changing the stable point id', () => {
    expect(withAdvancedPointNote(point, '  Watch reset timing  ')).toEqual({
      ...point,
      note: 'Watch reset timing',
    });
    expect(withAdvancedPointNote({ ...point, note: 'old' }, '   ')).toEqual(point);
  });

  it('strips game and point notes from shared snapshots', () => {
    const game = {
      id: 'game-1',
      schemaVersion: 3,
      createdAt: 1,
      updatedAt: 1,
      gameType: 'game',
      status: 'final',
      focusSideId: 'home',
      initialReceivingSideId: 'home',
      metadata: { title: 'Game', notes: 'private game' },
      settings: { locationMode: 'none' },
      sides: [
        { id: 'home', label: 'Home', trackingMode: 'full-roster' },
        { id: 'away', label: 'Away', trackingMode: 'anonymous' },
      ],
      participants: [],
      points: [{ ...point, note: 'private point' }],
    } satisfies AdvancedTrackedGame;

    const shared = withoutAdvancedPrivateNotes(game);
    expect(shared.metadata).toEqual({ title: 'Game' });
    expect(shared.points[0]).toEqual(point);
  });

  it('returns a note-free game unchanged', () => {
    const game = {
      id: 'game-1',
      schemaVersion: 3,
      createdAt: 1,
      updatedAt: 1,
      gameType: 'game',
      status: 'final',
      focusSideId: 'home',
      initialReceivingSideId: 'home',
      metadata: { title: 'Game' },
      settings: { locationMode: 'none' },
      sides: [
        { id: 'home', label: 'Home', trackingMode: 'full-roster' },
        { id: 'away', label: 'Away', trackingMode: 'anonymous' },
      ],
      participants: [],
      points: [point],
    } satisfies AdvancedTrackedGame;

    expect(withoutAdvancedPrivateNotes(game)).toBe(game);
  });
});

function makeGame(overrides: Partial<AdvancedTrackedGame> = {}): AdvancedTrackedGame {
  return {
    id: 'game-1',
    schemaVersion: 3,
    createdAt: 1,
    updatedAt: 1,
    gameType: 'game',
    status: 'final',
    focusSideId: 'home',
    initialReceivingSideId: 'home',
    settings: { locationMode: 'none' },
    sides: [
      { id: 'home', label: 'Home', trackingMode: 'full-roster' },
      { id: 'away', label: 'Away', trackingMode: 'anonymous' },
    ],
    participants: [],
    points: [point],
    ...overrides,
  };
}

describe('advancedGameHasNotes', () => {
  it('detects a game note or a point note', () => {
    expect(advancedGameHasNotes(makeGame())).toBe(false);
    expect(advancedGameHasNotes(makeGame({ metadata: { notes: 'Game note' } }))).toBe(true);
    expect(advancedGameHasNotes(makeGame({ points: [{ ...point, note: 'Point note' }] }))).toBe(
      true,
    );
  });
});

describe('withLocalAdvancedNotes', () => {
  it('applies local notes to the imported game by point id and drops notes for removed points', () => {
    const importedGame = makeGame({
      metadata: { title: 'Imported title' },
      points: [point, { id: 'point-2', lines: [], possessions: [] }],
    });
    const localGame = makeGame({
      metadata: { title: 'Local title', notes: 'Local game note' },
      points: [
        { ...point, note: 'Local point note' },
        { id: 'point-removed', lines: [], possessions: [], note: 'Gone with its point' },
      ],
    });

    const mergedGame = withLocalAdvancedNotes(importedGame, localGame);

    expect(mergedGame.metadata).toEqual({ title: 'Imported title', notes: 'Local game note' });
    expect(mergedGame.points).toEqual([
      { ...point, note: 'Local point note' },
      { id: 'point-2', lines: [], possessions: [] },
    ]);
  });
});
