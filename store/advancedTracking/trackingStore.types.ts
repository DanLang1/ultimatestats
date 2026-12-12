import type { CorrectAdvancedPointActiveLinesInput } from '@/lib/advancedTracking/advancedPointLineCorrectionUtils';
import type { CorrectAdvancedTouchInput } from '@/lib/advancedTracking/advancedTouchCorrectionUtils';
import type { CorrectAdvancedTurnoverInput } from '@/lib/advancedTracking/advancedTurnoverCorrectionUtils';
import type { CaptureIntent, CaptureIntentResult } from '@/lib/advancedTracking/captureIntentUtils';
import type { RecordPullInput, UpdateThrowTypeInput } from '@/lib/advancedTracking/captureWrites';
import type { CreateAdvancedGameInput } from '@/lib/advancedTracking/gameMutations';
import type {
  RecordInjurySubsInput,
  UpdateInjurySubsInput,
} from '@/lib/advancedTracking/injurySubUtils';
import type { AdvancedTrackingUndoEntry } from '@/lib/advancedTracking/persistenceTypes';
import type {
  AdvancedGameEndReason,
  AdvancedTrackedGame,
  GameClockPauseReason,
  GameMetadata,
  InjurySubChange,
  PlayerRef,
} from '@/lib/advancedTracking/types';

export type {
  CreateAdvancedGameInput,
  InjurySubChange,
  RecordInjurySubsInput,
  UpdateInjurySubsInput,
  UpdateThrowTypeInput,
};

/** A timeout is always called by a side; the store derives whether it spends the floater. */
export type RecordStoppageInput =
  | { reason: 'timeout'; sideId: string }
  | { reason: 'injury' | 'manual_pause'; sideId?: string };

/**
 * Recoverable UI state for the point that has not started yet. It remains separate from the
 * canonical game record until `recordPull` creates that point.
 */
export interface PendingNextPointLineSelection {
  gameId: string;
  afterPointId: string | null;
  participantIdsBySide: Record<string, string[]>;
}

/** The store derives whether the timeout spends the floater. */
interface RecordBetweenPointTimeoutInput {
  sideId: string;
}

export interface UpdatePointNoteInput {
  pointId: string;
  note: string;
}

export interface ImportAdvancedGameOptions {
  /** Keep the existing local copy's notes, for imports that were shared without notes. */
  keepLocalNotes: boolean;
}

export type { AdvancedTrackingUndoEntry } from '@/lib/advancedTracking/persistenceTypes';

export interface AdvancedTrackingState {
  currentGameId: string | null;
  currentGame: AdvancedTrackedGame | null;
  undoStack: AdvancedTrackingUndoEntry[];
  pendingNextPointLineSelection: PendingNextPointLineSelection | null;
  isHalftimeBreakActive: boolean;
  halftimeTimerStartedAt: number | null;
  halftimeTimerDurationSeconds: number;
  loadCurrentGame: () => Promise<AdvancedTrackedGame | null>;
  createGame: (input: CreateAdvancedGameInput) => string;
  clearHalftimeBreak: () => void;
  startHalftimeTimer: () => void;
  pauseHalftimeTimer: (timeLeftSeconds: number) => void;
  adjustHalftimeTimer: (timeLeftSeconds: number, deltaMinutes: number) => void;
  resetHalftimeTimer: () => void;
  savePendingNextPointLineSelection: (sideId: string, participantIds: string[]) => void;
  clearPendingNextPointLineSelection: () => void;
  resetCurrentGame: () => void;
  finalizeGame: () => Promise<void>;
  finishTerminatedGame: (endReason?: AdvancedGameEndReason) => Promise<void>;
  updateGameMetadata: (metadata: GameMetadata) => Promise<void>;
  updatePointNote: (input: UpdatePointNoteInput) => Promise<void>;
  correctCurrentTouch: (input: CorrectAdvancedTouchInput) => Promise<void>;
  correctCurrentTurnover: (input: CorrectAdvancedTurnoverInput) => Promise<void>;
  correctCurrentGamePointActiveLines: (
    input: CorrectAdvancedPointActiveLinesInput,
  ) => Promise<void>;
  triggerHalftimeEarly: () => boolean;
  startGameClockPause: (reason: GameClockPauseReason) => string;
  resumeGameClockPause: (pauseId: string) => void;
  recordBetweenPointTimeout: (input: RecordBetweenPointTimeoutInput) => string;
  endBetweenPointTimeout: (transitionId: string) => void;
  cancelBetweenPointTimeout: (transitionId: string) => void;
  recordPull: (input: RecordPullInput) => string;
  amendOpeningPullAsDropped: (receiver: PlayerRef) => void;
  recordCaptureIntent: (intent: CaptureIntent) => CaptureIntentResult;
  setCurrentPossessionRedZone: (isRedZone: boolean) => void;
  updateThrowType: (input: UpdateThrowTypeInput) => void;
  recordStoppage: (input: RecordStoppageInput) => string;
  resumeStoppage: (actionId: string) => void;
  cancelStoppage: (actionId: string) => void;
  recordInjurySubs: (input: RecordInjurySubsInput) => string;
  updateInjurySubs: (input: UpdateInjurySubsInput) => void;
  undoLastOperation: () => boolean;
  importAdvancedGame: (
    game: AdvancedTrackedGame,
    options: ImportAdvancedGameOptions,
  ) => Promise<void>;
  deleteSavedGame: (gameId: string) => Promise<void>;
}
