export type TurnoverType = 'block' | 'throwaway' | 'drop' | 'fiftyfifty';
export type TeamSide = 'team1' | 'team2';

// Unified event model - all game events in chronological order
// NOTE: gameId is optional because events are created during live gameplay before the game is saved.
// When a game is saved, gameId is stamped on all events for future-proofing:
// - Currently events are nested in SavedGame.events[], so gameId is redundant
// - But if we later migrate to a flat database table (e.g. SQLite), we'll need gameId as a foreign key
// - Pre-populating it now avoids a data migration when that happens
export type GoalEvent = {
  type: 'goal';
  team: TeamSide;
  goalPlayerId: string | null;
  assistPlayerId: string | null;
  gameId?: string; // Populated on save - links to SavedGame.id
  elapsedMs?: number;
  pointNumber?: number; // Point this event belongs to (absent in games saved before this field existed)
  triggeredHalftime?: boolean; // True if this goal was the one that actually sent the game to halftime
  triggeredSoftcap?: boolean; // True if this goal was the one that activated the soft cap
};

export type TurnoverEvent = {
  type: 'turnover';
  team: TeamSide; // Team receiving the turnover attribution (blocker or team that lost possession)
  subtype: TurnoverType;
  playerId: string | null;
  player2Id?: string | null; // Second player ID for 50/50 turnovers
  gameId?: string; // Populated on save - links to SavedGame.id
  elapsedMs?: number;
  pointNumber?: number; // Point this event belongs to (absent in games saved before this field existed)
};

export type TimeoutEvent = {
  type: 'timeout';
  team: TeamSide; // Team that called the timeout
  index: number; // Which timeout slot (0, 1 for regular timeouts)
  isFloater: boolean;
  gameId?: string; // Populated on save - links to SavedGame.id
  elapsedMs?: number;
  pointTimerWasPaused?: boolean; // Timer state BEFORE timeout (for undo restoration)
  pointNumber?: number; // Point this event belongs to (absent in games saved before this field existed)
};

export type GameEvent = GoalEvent | TurnoverEvent | TimeoutEvent;
