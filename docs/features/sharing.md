# Sharing

> Maintained reference for the implemented game, advanced-game, and team sharing flow.

## Scope

Sharing creates a point-in-time copy. Imported data is independent from the sender's copy; this is
not account sync or collaborative editing.

Advanced-game and point notes are private unless the sender turns on "Include notes" in the share
confirmation, which is offered only when a shared advanced game has notes and starts off. Advanced
payloads carry `includesNotes`; when it is not `true` (including payloads from older app versions),
serializers omit `metadata.notes` and `points[].note` and validation strips them before import.
Shared notes must be text within `MAX_ADVANCED_GAME_NOTE_LENGTH`. Showcase copies never include
notes.

Supported payload types:

| Type             | Data                                                             |
| ---------------- | ---------------------------------------------------------------- |
| `game`           | One basic `SavedGame`                                            |
| `games`          | Up to 10 basic games                                             |
| `advanced-game`  | One `AdvancedTrackedGame`                                        |
| `advanced-games` | Up to 10 advanced games                                          |
| `team`           | One `SavedTeam`, including that team's line presets when present |

`lib/sharing/types.ts` is the source of truth for the payload union. Basic payloads use
`CURRENT_SCHEMA_VERSION`; advanced payloads use `ADVANCED_TRACKING_SCHEMA_VERSION`.

## Delivery

`uploadPayload()` stores the serialized snapshot in the Supabase `shared_payloads` table under a
six-character ID and returns:

```text
https://u-stat.app/s/<payload-type>/<share-id>
```

The route `app/s/[kind]/[shareId].tsx` accepts only the supported payload types and declaratively
redirects to `/import`. The import screen loads the payload through `useShareImport`, previews what
will be created or replaced, and performs the appropriate basic or advanced persistence action.

## Import Rules

- A game with an existing ID is presented as an update.
- Updating an advanced game replaces its notes with the shared notes when the payload includes
  notes; otherwise the local copy's game and point notes are kept.
- Bulk imports report how many records already exist.
- Team imports detect an existing team ID and let the user choose whether to update the roster or
  keep the local copy.
- Imported records receive `importedAt`.
- Basic games are written through `useSavedBasicGamesStore`; teams through `useTeamStore`.
- Advanced games are written through `useSavedAdvancedGamesStore`, which persists them to SQLite.
- Team line presets are imported through `useLinePresetsStore`.
- Persistence must finish before success is displayed, navigation, or another action invalidates the
  importing state. The preview actions are replaced by an importing indicator during saves; a failed
  save shows an error instead of completion. Team imports also await line-preset persistence.

## Validation and Limits

All downloaded data passes through `validatePayload()` before use. Validation rejects unsupported
schema versions and malformed or oversized records.

Current limits are defined in `lib/sharing/validate.ts`:

- 500 events per basic game
- 50 players per basic roster
- 100 points, 1,000 possessions, 5,000 actions, and 100 participants per advanced game
- 10 games per bulk payload (`MAX_SHARE_GAMES` in `lib/constants.ts`)
- 20 line presets per shared team
- 200 characters for validated strings

When these limits change, update validation tests and this document together.

Sharing and import use the same `MAX_SHARE_GAMES` (10) cap for basic and advanced games. The
server's `payload_size_limit` constraint caps a payload at 4 MB of uncompressed JSONB, which fits 10
advanced games with room to spare.

`uploadPayload()` runs `validatePayload()` on outgoing payloads too, so a share the recipient could
never import is blocked before upload.

## Errors

Validation throws `InvalidSharePayloadError` with a `reason` of `malformed`, `exceeds-limit`, or
`newer-version`. Upload failures throw `ShareUploadError` with a `reason` of `network` (status 0),
`too-large` (HTTP 413 or the `payload_size_limit` check constraint), or `server`.

- Share UI: `getShareUploadErrorMessage()` in `lib/sharing/shareActionUtils.ts` maps these to
  user copy and falls back to each screen's `errorMessage`. Network failures and local data over
  the share limits are not reported to Sentry. Malformed local data is reported, since it means our
  own records fail validation. Other upload failures, including server size refusals, are reported
  with status, code, and payload length.
- Import UI: `useShareImport` shows distinct copy for not found, newer version, over limits,
  invalid data, and connection failures.

## Key Files

| Area                 | Source                                      |
| -------------------- | ------------------------------------------- |
| Payload union        | `lib/sharing/types.ts`                      |
| Serialization        | `lib/sharing/serialize.ts`                  |
| Validation           | `lib/sharing/validate.ts`                   |
| Upload and fetch     | `lib/sharing/share.ts`                      |
| Import state         | `hooks/useShareImport.ts`                   |
| Import UI            | `app/(main)/import.tsx`                     |
| Deep-link redirect   | `app/s/[kind]/[shareId].tsx`                |
| Basic persistence    | `store/basic/savedGamesStore.ts`            |
| Advanced persistence | `store/advancedTracking/savedGamesStore.ts` |
| Payload tests        | `lib/__tests__/validatePayload.test.ts`     |

## Platform Setup

Universal-link and App Link declarations live in `app.config.js`. Supabase deployment is an
operational dependency outside this repository's React Native implementation. Before changing a
payload kind or URL shape, update the app route, platform declarations, validation, and tests as
one coordinated change.
