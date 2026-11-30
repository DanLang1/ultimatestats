# Basic Between-Points Screen

> **Status**: Planned.

## Goal

Give basic stat-tracking games one between-points state on the scoreboard, like the advanced
tracker's `between-points` surface. Halftime becomes a variant of it. Line selection, the point
summary, timeouts, and starting the next point all happen from there instead of from three
separate routes.

## Today

After a basic point, `StatEntryOverlay.handleComplete` and `LiveScoreboard` route to one of:

- `/line-editor` when `shouldShowLinePrompt()`; its header doubles as the last-point summary.
- `/point-summary-modal` when the point timer is on; it calls `startPoint()`.
- `/halftime-modal` when `isHalftimeBreak`; the scoreboard also `<Redirect>`s there, so the
  scoreboard cannot be seen during the break and the modal's close button leaves for the dashboard.

`addGoalEvent` already clears `currentPointStartTime`, and `startPoint()` sets it, so "between
points" exists in the store as "the point timer has not started", without a name.

Advanced: `TrackerSurface` switches on `state.kind`; `between-points` renders
`HalftimeBetweenPointDisplay` during halftime and `BetweenPointDisplay` otherwise. Line selection
is a separate page reached from that surface.

## Behavior

Applies when `statTrackingEnabled`. Score-only games keep today's one-tap flow.

- After every point, including the end of pre-game, the scoreboard shows the between-points panel.
  The line editor no longer opens on its own.
- The panel shows:
  - the score and game clock (already on the scoreboard)
  - the last point's outcome, turnovers, and duration (from the line editor header and point
    summary modal)
  - **Set line** when line calling is on: pushes `/line-editor`, which returns to the panel
  - timeouts for both teams, taken before the pull
  - **Start point**: calls `startPoint()` and shows the live scoreboard
- Halftime: the same panel adds the halftime timer and first-half stats from `halftime-modal`.
  Start point ends the break (`useHalftimeTimer().handleContinue`).
- Undo stays available on the panel. Undoing the last goal returns to the live point it came from;
  at halftime that also leaves the break (`rederiveHalftimeAndTimeouts`).
- Basic games have no notes, so the panel has no note button.

## Change Surface

- `components/basic/scoreboard/LiveScoreboard.tsx`: render the panel instead of the live controls
  while between points; drop the `/halftime-modal`, `/point-summary-modal`, and automatic
  `/line-editor` pushes.
- `app/(main)/(hub)/(game)/scoreboard.tsx`: remove the halftime `<Redirect>`.
- `components/basic/stat-entry/StatEntryOverlay.tsx`: finish without choosing a destination.
- New `components/basic/scoreboard/BetweenPointsPanel.tsx` (and a halftime variant), built from the
  content of `halftime-modal` and `point-summary-modal`.
- `app/(main)/line-editor.tsx`: drop the point-summary header and the `first-line` mode added for
  pre-game; confirm and skip return to the scoreboard.
- `app/(main)/pre-game-confirm.tsx`: start the game and go to the scoreboard; the panel offers the
  first line.
- Delete `app/(modals)/halftime-modal.tsx` and `app/(modals)/point-summary-modal.tsx` once nothing
  routes to them.
- Store: decide whether "between points" stays derived (`currentPointStartTime === null` and no
  pending stat entry) or gets a named field. Prefer derived, matching the project's derived-state
  rule; a named selector keeps call sites readable.
- Tests: `test/routes/ModalRoutes.test.tsx`, `test/routes/BasicGameRoutes.test.tsx`,
  `test/routes/LineEditors.test.tsx`, plus a scoreboard route test for the panel.
- Maestro: `basic-line-calling`, `basic-timers`, `basic-game-clock`,
  `basic-game-format-end-early`, `basic-restart-resume`; check
  `select-line-and-pull` for basic use.

## Decisions

- Scoring waits for Start point; the score buttons are disabled on the panel.
- The game clock keeps running between points.
- Halftime moves onto the panel in its own commit, after the regular panel ships.
- Restart: `currentPointStartTime` is persisted, so a game closed between points reopens on the
  panel.

## Open Questions

1. With the point timer off, nothing calls `startPoint()`, so `currentPointStartTime` stays null
   for the whole game and cannot mark "between points". Either always record the start time (the
   setting only hides the timer) or add a persisted `isBetweenPoints` field.
2. Advanced uses one button: Next point opens line selection, and confirming the line starts the
   point. Basic could do the same (Start point opens the line editor when line calling is on), or
   keep separate Set line and Start point buttons.
