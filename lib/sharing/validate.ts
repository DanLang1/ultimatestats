import {
  withNormalizedAdvancedNotes,
  withoutAdvancedPrivateNotes,
} from '@/lib/advancedTracking/gameNoteUtils';
import { migrateAdvancedTrackedGame } from '@/lib/advancedTracking/migrations';
import { isValidLineSize } from '@/lib/advancedTracking/trackingUtils';
import {
  ADVANCED_TRACKING_SCHEMA_VERSION,
  FLIP_CHOICES,
  FLIP_RESULTS,
  GAME_STATUSES,
  PULL_RESULTS,
  SIDE_TRACKING_MODES,
  STOPPAGE_REASONS,
  THROW_RESULT_SPECS,
  THROW_RESULTS,
  THROW_TYPES,
  type AdvancedTrackedGame,
  type FieldLocation,
  type PlayerRef,
  type PossessionAction,
  type ThrowResult,
  getEligibleThrowTypes,
  hasRequiredThrowDefender,
} from '@/lib/advancedTracking/types';
import { MAX_ADVANCED_GAME_NOTE_LENGTH, MAX_SHARE_GAMES } from '@/lib/constants';
import { CURRENT_SCHEMA_VERSION } from '@/lib/storage/types';
import type { LinePreset, SavedGame, SavedTeam } from '@/lib/storage/types';
import { isRecord } from '@/lib/utils';

import type { SharedPayload } from './types';

const MAX_PAYLOAD_EVENTS = 500;
const MAX_ADVANCED_POINTS = 100;
const MAX_ADVANCED_POSSESSIONS = 1000;
const MAX_ADVANCED_ACTIONS = 5000;
const MAX_ADVANCED_PARTICIPANTS = 100;
const MAX_ROSTER_SIZE = 50;
const MAX_STRING_LENGTH = 200;

export type InvalidSharePayloadReason = 'malformed' | 'exceeds-limit' | 'newer-version';

/** A shared payload that cannot be imported, either on download or when checked before upload. */
export class InvalidSharePayloadError extends Error {
  readonly reason: InvalidSharePayloadReason;

  constructor(message: string, reason: InvalidSharePayloadReason = 'malformed') {
    super(message);
    this.name = 'InvalidSharePayloadError';
    this.reason = reason;
  }
}

function isString(val: unknown): val is string {
  return typeof val === 'string';
}

function isOneOf<T extends string>(values: readonly T[], val: unknown): val is T {
  return (values as readonly unknown[]).includes(val);
}

function isNumber(val: unknown): val is number {
  return typeof val === 'number' && !isNaN(val);
}

function isFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

function sanitizeString(val: unknown): string {
  if (!isString(val)) return '';
  return val.slice(0, MAX_STRING_LENGTH);
}

function validateGame(data: unknown): asserts data is SavedGame {
  if (!isRecord(data)) {
    throw new InvalidSharePayloadError('Invalid payload: missing data');
  }
  if (!isString(data.id) || data.id.length === 0) {
    throw new InvalidSharePayloadError('Invalid payload: missing data id');
  }
  if (!isString(data.team2Name)) {
    throw new InvalidSharePayloadError('Invalid game: missing team2Name');
  }
  if (!isNumber(data.team1Score) || !isNumber(data.team2Score)) {
    throw new InvalidSharePayloadError('Invalid game: missing scores');
  }
  if (data.playedAt !== undefined && !isNumber(data.playedAt)) {
    throw new InvalidSharePayloadError('Invalid game: invalid playedAt');
  }
  if (!Array.isArray(data.events)) {
    throw new InvalidSharePayloadError('Invalid game: missing events');
  }
  if (data.events.length > MAX_PAYLOAD_EVENTS) {
    throw new InvalidSharePayloadError('Invalid game: too many events', 'exceeds-limit');
  }
  if (!isRecord(data.team1) || !Array.isArray(data.team1.roster)) {
    throw new InvalidSharePayloadError('Invalid game: missing team1 roster');
  }
  if (data.team1.roster.length > MAX_ROSTER_SIZE) {
    throw new InvalidSharePayloadError('Invalid game: roster too large', 'exceeds-limit');
  }
}

function validateTeam(data: unknown): asserts data is SavedTeam {
  if (!isRecord(data)) {
    throw new InvalidSharePayloadError('Invalid team: missing data');
  }
  if (!isString(data.id) || data.id.length === 0) {
    throw new InvalidSharePayloadError('Invalid payload: missing data id');
  }
  if (!isString(data.name) || data.name.length === 0) {
    throw new InvalidSharePayloadError('Invalid team: missing name');
  }
  if (!Array.isArray(data.roster)) {
    throw new InvalidSharePayloadError('Invalid team: missing roster');
  }
  if (data.roster.length > MAX_ROSTER_SIZE) {
    throw new InvalidSharePayloadError('Invalid team: roster too large', 'exceeds-limit');
  }
}

function validatePlayerRef(ref: unknown): asserts ref is PlayerRef {
  if (!isRecord(ref)) {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid player reference');
  }
  if (ref.refType === 'participant') {
    if (!isString(ref.participantId) || ref.participantId.length === 0) {
      throw new InvalidSharePayloadError('Invalid advanced game: missing participantId');
    }
    return;
  }
  if (ref.refType !== 'unknown' && ref.refType !== 'untracked') {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid player reference type');
  }
}

function validateFieldLocation(location: unknown): asserts location is FieldLocation {
  if (!isRecord(location)) {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid field location');
  }
  if (location.locationType === 'zone') {
    if (!isString(location.zoneId)) {
      throw new InvalidSharePayloadError('Invalid advanced game: missing zoneId');
    }
    return;
  }
  if (location.locationType === 'xy') {
    if (!isNumber(location.x) || !isNumber(location.y)) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid xy location');
    }
    return;
  }
  throw new InvalidSharePayloadError('Invalid advanced game: invalid field location type');
}

function validateOptionalPlayerRef(ref: unknown): asserts ref is PlayerRef | undefined {
  if (ref !== undefined) {
    validatePlayerRef(ref);
  }
}

function validateOptionalFieldLocation(location: unknown) {
  if (location !== undefined) {
    validateFieldLocation(location);
  }
}

function validateOptionalThrowDetails(details: unknown, result: ThrowResult) {
  if (details === undefined) return;
  if (!isRecord(details) || !isOneOf(THROW_TYPES, details.type)) {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid throw details');
  }
  const eligibleTypes = getEligibleThrowTypes(result);
  if (!eligibleTypes.includes(details.type)) {
    if (details.type === 'backfield_reset') {
      throw new InvalidSharePayloadError(
        'Invalid advanced game: backfield reset details require a turnover result',
      );
    }
    throw new InvalidSharePayloadError(
      'Invalid advanced game: throw details require an eligible throw result',
    );
  }
}

function validateAdvancedAction(
  action: unknown,
  fullRosterSideIds: Set<string>,
): asserts action is PossessionAction {
  if (!isRecord(action)) {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid action');
  }
  if (!isString(action.id) || action.id.length === 0) {
    throw new InvalidSharePayloadError('Invalid advanced game: missing action id');
  }

  if (action.kind === 'pull') {
    if (!isString(action.sideId) || !isString(action.receivingSideId)) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid pull side');
    }
    validatePlayerRef(action.puller);
    validateOptionalPlayerRef(action.receiver);
    validateOptionalFieldLocation(action.origin);
    validateOptionalFieldLocation(action.landing);
    if (!isOneOf(PULL_RESULTS, action.result)) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid pull result');
    }
    return;
  }

  if (action.kind === 'disc_pickup') {
    if (!isString(action.sideId)) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid pickup side');
    }
    validatePlayerRef(action.player);
    validateOptionalFieldLocation(action.location);
    return;
  }

  if (action.kind === 'throw') {
    if (!isString(action.sideId)) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid throw side');
    }
    validatePlayerRef(action.thrower);
    validateOptionalPlayerRef(action.toPlayer);
    validateOptionalPlayerRef(action.defender);
    validateOptionalFieldLocation(action.origin);
    validateOptionalFieldLocation(action.target);
    if (!isOneOf(THROW_RESULTS, action.result)) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid throw result');
    }
    if (!hasRequiredThrowDefender({ result: action.result, defender: action.defender })) {
      throw new InvalidSharePayloadError(
        'Invalid advanced game: throw result requires a tracked defender',
      );
    }
    if (action.details !== undefined && !fullRosterSideIds.has(action.sideId)) {
      throw new InvalidSharePayloadError(
        'Invalid advanced game: throw details require a fully tracked side',
      );
    }
    validateOptionalThrowDetails(action.details, action.result);
    return;
  }

  if (action.kind === 'stoppage') {
    if (!isOneOf(STOPPAGE_REASONS, action.reason)) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid stoppage reason');
    }
    if (action.sideId !== undefined && !isString(action.sideId)) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid stoppage side');
    }
    return;
  }

  throw new InvalidSharePayloadError('Invalid advanced game: invalid action kind');
}

function validateAdvancedGame(data: unknown): asserts data is AdvancedTrackedGame {
  if (!isRecord(data)) {
    throw new InvalidSharePayloadError('Invalid advanced game: missing data');
  }
  if (!isString(data.id) || data.id.length === 0) {
    throw new InvalidSharePayloadError('Invalid payload: missing data id');
  }
  if (!isNumber(data.schemaVersion)) {
    throw new InvalidSharePayloadError('Invalid advanced game: missing schemaVersion');
  }
  const hasInvalidMetadata =
    data.metadata !== undefined && (!isRecord(data.metadata) || Array.isArray(data.metadata));
  if (hasInvalidMetadata) {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid metadata');
  }
  if (data.schemaVersion > ADVANCED_TRACKING_SCHEMA_VERSION) {
    throw new InvalidSharePayloadError(
      `Invalid advanced game: schema version ${data.schemaVersion} is newer than supported version ${ADVANCED_TRACKING_SCHEMA_VERSION}`,
      'newer-version',
    );
  }
  if (!isNumber(data.createdAt) || !isNumber(data.updatedAt)) {
    throw new InvalidSharePayloadError('Invalid advanced game: missing timestamps');
  }
  if (data.importedAt !== undefined && !isNumber(data.importedAt)) {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid importedAt');
  }
  if (!isOneOf(GAME_STATUSES, data.status)) {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid status');
  }
  if (!isString(data.focusSideId) || !isString(data.initialReceivingSideId)) {
    throw new InvalidSharePayloadError('Invalid advanced game: missing side ids');
  }
  if (data.flip !== undefined) {
    if (!isRecord(data.flip) || !isOneOf(FLIP_RESULTS, data.flip.result)) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid flip result');
    }
    if (data.flip.choice !== undefined && !isOneOf(FLIP_CHOICES, data.flip.choice)) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid flip choice');
    }
    if (data.flip.result === 'lost' && data.flip.choice !== undefined) {
      throw new InvalidSharePayloadError(
        'Invalid advanced game: lost flip cannot include a choice',
      );
    }
  }
  if (!isRecord(data.settings) || !isString(data.settings.locationMode)) {
    throw new InvalidSharePayloadError('Invalid advanced game: missing settings');
  }
  const { format } = data.settings;
  if (isRecord(format) && format.lineSize !== undefined && !isValidLineSize(format.lineSize)) {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid line size');
  }
  const { possessionCount, actionCount } = validateAdvancedGameStructure(data);

  if (possessionCount > MAX_ADVANCED_POSSESSIONS) {
    throw new InvalidSharePayloadError(
      'Invalid advanced game: too many possessions',
      'exceeds-limit',
    );
  }
  if (actionCount > MAX_ADVANCED_ACTIONS) {
    throw new InvalidSharePayloadError('Invalid advanced game: too many actions', 'exceeds-limit');
  }
}

function isValidAdvancedNote(note: unknown): boolean {
  return note === undefined || (isString(note) && note.length <= MAX_ADVANCED_GAME_NOTE_LENGTH);
}

/** Only called when the sender shared notes; unshared notes are stripped without checking. */
function validateAdvancedNotes(data: AdvancedTrackedGame): void {
  if (!isValidAdvancedNote(data.metadata?.notes)) {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid game note');
  }
  if (data.points.some((point) => !isValidAdvancedNote(point.note))) {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid point note');
  }
}

function toValidatedAdvancedGame(raw: unknown, includesNotes: boolean): AdvancedTrackedGame {
  validateAdvancedGame(raw);
  if (!includesNotes) return withoutAdvancedPrivateNotes(migrateAdvancedTrackedGame(raw));
  validateAdvancedNotes(raw);
  return withNormalizedAdvancedNotes(migrateAdvancedTrackedGame(raw));
}

function validateAdvancedGameStructure(data: Record<string, unknown>): {
  possessionCount: number;
  actionCount: number;
} {
  if (!Array.isArray(data.sides) || data.sides.length !== 2) {
    throw new InvalidSharePayloadError('Invalid advanced game: expected two sides');
  }
  const fullRosterSideIds = new Set<string>();
  for (const side of data.sides) {
    validateAdvancedSide(side, fullRosterSideIds);
  }
  const focusSide = data.sides.find((side) => side.id === data.focusSideId);
  if (!isString(focusSide?.sourceTeamId) || focusSide.sourceTeamId.length === 0) {
    throw new InvalidSharePayloadError('Invalid advanced game: focus side missing source team');
  }
  if (!Array.isArray(data.participants)) {
    throw new InvalidSharePayloadError('Invalid advanced game: missing participants');
  }
  if (data.participants.length > MAX_ADVANCED_PARTICIPANTS) {
    throw new InvalidSharePayloadError(
      'Invalid advanced game: too many participants',
      'exceeds-limit',
    );
  }
  for (const participant of data.participants) {
    if (!isRecord(participant) || !isString(participant.id) || !isString(participant.name)) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid participant');
    }
  }
  if (!Array.isArray(data.points)) {
    throw new InvalidSharePayloadError('Invalid advanced game: missing points');
  }
  if (data.points.length > MAX_ADVANCED_POINTS) {
    throw new InvalidSharePayloadError('Invalid advanced game: too many points', 'exceeds-limit');
  }

  let possessionCount = 0;
  let actionCount = 0;
  for (const point of data.points) {
    const counts = validateAdvancedPoint(point, fullRosterSideIds);
    possessionCount += counts.possessionCount;
    actionCount += counts.actionCount;
  }
  return { possessionCount, actionCount };
}

function validateAdvancedSide(side: unknown, fullRosterSideIds: Set<string>): void {
  if (!isRecord(side) || !isString(side.id) || !isString(side.label)) {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid side');
  }
  if (!isOneOf(SIDE_TRACKING_MODES, side.trackingMode)) {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid tracking mode');
  }
  if (side.trackingMode === 'full-roster') fullRosterSideIds.add(side.id);
}

function validateAdvancedPoint(
  point: unknown,
  fullRosterSideIds: Set<string>,
): { possessionCount: number; actionCount: number } {
  if (!isRecord(point) || !isString(point.id) || !Array.isArray(point.lines)) {
    throw new InvalidSharePayloadError('Invalid advanced game: invalid point');
  }
  for (const line of point.lines) {
    if (!isRecord(line) || !isString(line.sideId) || !Array.isArray(line.participantIds)) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid point line');
    }
  }
  if (!Array.isArray(point.possessions)) {
    throw new InvalidSharePayloadError('Invalid advanced game: missing possessions');
  }
  if (point.revivalPauses !== undefined) {
    if (
      !Array.isArray(point.revivalPauses) ||
      point.revivalPauses.some(
        (pause) =>
          !isRecord(pause) ||
          !isFiniteNumber(pause.pausedAt) ||
          !isFiniteNumber(pause.resumedAt) ||
          pause.resumedAt < pause.pausedAt,
      )
    ) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid point revival pause');
    }
  }
  let actionCount = 0;
  for (const possession of point.possessions) {
    if (!isRecord(possession) || !isString(possession.id) || !isString(possession.sideId)) {
      throw new InvalidSharePayloadError('Invalid advanced game: invalid possession');
    }
    if (!Array.isArray(possession.actions)) {
      throw new InvalidSharePayloadError('Invalid advanced game: missing actions');
    }
    actionCount += possession.actions.length;
    for (const action of possession.actions) {
      validateAdvancedAction(action, fullRosterSideIds);
    }
    if (possession.redZone !== undefined) {
      if (
        !isRecord(possession.redZone) ||
        !isFiniteNumber(possession.redZone.enteredAt) ||
        (possession.redZone.anonymousScaffold !== undefined &&
          possession.redZone.anonymousScaffold !== true)
      ) {
        throw new InvalidSharePayloadError('Invalid advanced game: invalid red-zone data');
      }
      if (possession.redZone.anonymousScaffold === true) {
        const [scaffoldAction] = possession.actions;
        if (
          fullRosterSideIds.has(possession.sideId) ||
          !isRecord(scaffoldAction) ||
          scaffoldAction.kind !== 'disc_pickup' ||
          !isRecord(scaffoldAction.player) ||
          scaffoldAction.player.refType !== 'untracked'
        ) {
          throw new InvalidSharePayloadError('Invalid advanced game: invalid red-zone data');
        }
      }
      const enteredAt = possession.redZone.enteredAt;
      if (isFiniteNumber(point.startedAt) && enteredAt < point.startedAt) {
        throw new InvalidSharePayloadError('Invalid advanced game: invalid red-zone data');
      }
      const outcomeAction = possession.actions.findLast(
        (action) => isRecord(action) && action.kind !== 'stoppage',
      );
      const outcomeRecordedAt = isRecord(outcomeAction) ? outcomeAction.recordedAt : undefined;
      const outcomeIsResolved =
        isRecord(outcomeAction) &&
        ((outcomeAction.kind === 'throw' &&
          isOneOf(THROW_RESULTS, outcomeAction.result) &&
          THROW_RESULT_SPECS[outcomeAction.result].outcome !== 'continues') ||
          (outcomeAction.kind === 'pull' && outcomeAction.result === 'dropped'));
      if (outcomeIsResolved && isFiniteNumber(outcomeRecordedAt) && enteredAt > outcomeRecordedAt) {
        throw new InvalidSharePayloadError('Invalid advanced game: invalid red-zone data');
      }
    }
  }
  return { possessionCount: point.possessions.length, actionCount };
}

const MAX_PRESETS = 20;

function validatePresets(presets: unknown[]) {
  if (presets.length > MAX_PRESETS) {
    throw new InvalidSharePayloadError('Invalid payload: too many presets', 'exceeds-limit');
  }
  for (const preset of presets) {
    if (!isRecord(preset)) {
      throw new InvalidSharePayloadError('Invalid preset: not an object');
    }
    if (!isString(preset.id) || !isString(preset.name) || !isString(preset.teamId)) {
      throw new InvalidSharePayloadError('Invalid preset: missing required fields');
    }
    if (!Array.isArray(preset.playerIds)) {
      throw new InvalidSharePayloadError('Invalid preset: missing playerIds');
    }
  }
}

function validateGamesPayload(
  payload: Record<string, unknown>,
  schemaVersion: number,
): SharedPayload {
  if (!Array.isArray(payload.data)) {
    throw new InvalidSharePayloadError('Invalid payload: games data must be an array');
  }
  if (payload.data.length === 0) {
    throw new InvalidSharePayloadError('Invalid payload: no games in payload');
  }
  if (payload.data.length > MAX_SHARE_GAMES) {
    throw new InvalidSharePayloadError(
      `Invalid payload: too many games (max ${MAX_SHARE_GAMES})`,
      'exceeds-limit',
    );
  }
  for (const item of payload.data) {
    validateGame(item);
  }
  return {
    type: 'games',
    appVersion: sanitizeString(payload.appVersion),
    schemaVersion,
    sharedAt: isNumber(payload.sharedAt) ? payload.sharedAt : Date.now(),
    data: payload.data,
  };
}

function validateAdvancedGamesPayload(
  payload: Record<string, unknown>,
  schemaVersion: number,
): SharedPayload {
  if (!Array.isArray(payload.data)) {
    throw new InvalidSharePayloadError('Invalid payload: advanced games data must be an array');
  }
  if (payload.data.length === 0) {
    throw new InvalidSharePayloadError('Invalid payload: no games in payload');
  }
  if (payload.data.length > MAX_SHARE_GAMES) {
    throw new InvalidSharePayloadError(
      `Invalid payload: too many games (max ${MAX_SHARE_GAMES})`,
      'exceeds-limit',
    );
  }
  const includesNotes = payload.includesNotes === true;
  const games = payload.data.map((item) => toValidatedAdvancedGame(item, includesNotes));
  return {
    type: 'advanced-games',
    appVersion: sanitizeString(payload.appVersion),
    schemaVersion,
    sharedAt: isNumber(payload.sharedAt) ? payload.sharedAt : Date.now(),
    includesNotes,
    data: games,
  };
}

export function validatePayload(raw: unknown): SharedPayload {
  if (!isRecord(raw)) {
    throw new InvalidSharePayloadError('Invalid payload: not an object');
  }

  const schemaVersion = raw.schemaVersion;
  if (!isNumber(schemaVersion)) {
    throw new InvalidSharePayloadError('Invalid payload: missing schemaVersion');
  }

  if (
    raw.type !== 'game' &&
    raw.type !== 'advanced-game' &&
    raw.type !== 'advanced-games' &&
    raw.type !== 'team' &&
    raw.type !== 'games'
  ) {
    throw new InvalidSharePayloadError('Invalid payload: unknown type');
  }

  const currentSchemaVersion =
    raw.type === 'advanced-game' || raw.type === 'advanced-games'
      ? ADVANCED_TRACKING_SCHEMA_VERSION
      : CURRENT_SCHEMA_VERSION;
  if (schemaVersion > currentSchemaVersion) {
    throw new InvalidSharePayloadError(
      `Invalid payload: schema version ${schemaVersion} is newer than supported version ${currentSchemaVersion}`,
      'newer-version',
    );
  }

  if (raw.type === 'games') {
    return validateGamesPayload(raw, schemaVersion);
  }

  if (raw.type === 'advanced-games') {
    return validateAdvancedGamesPayload(raw, schemaVersion);
  }

  let presets: LinePreset[] | undefined;
  if (Array.isArray(raw.presets)) {
    validatePresets(raw.presets);
    presets = raw.presets;
  }

  const base = {
    appVersion: sanitizeString(raw.appVersion),
    schemaVersion,
    sharedAt: isNumber(raw.sharedAt) ? raw.sharedAt : Date.now(),
    ...(presets !== undefined && { presets }),
  };

  if (raw.type === 'game') {
    validateGame(raw.data);
    return { ...base, type: 'game', data: raw.data };
  }

  if (raw.type === 'advanced-game') {
    const includesNotes = raw.includesNotes === true;
    return {
      ...base,
      type: 'advanced-game',
      includesNotes,
      data: toValidatedAdvancedGame(raw.data, includesNotes),
    };
  }

  validateTeam(raw.data);
  return { ...base, type: 'team', data: raw.data };
}
