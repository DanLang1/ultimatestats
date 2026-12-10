# Basic Between-Points Screen

> **Status**: Regular between-points page implemented; halftime pending.

## Goal

Give basic stat-tracking games one between-points state on the scoreboard, like the advanced
tracker's `between-points` surface. Halftime becomes a variant of it. Line selection, the point
summary, timeouts, and starting the next point all happen from there instead of from three
separate routes.

## Before

After a basic point, `StatEntryOverlay.handleComplete` and `LiveScoreboard` routed to one of:

- `/line-editor` when line calling needed a line; its header doubled as the last-point summary.
- `/point-summary-modal` when the point timer was on; it called `startPoint()`. Both are gone.
- `/halftime-modal` when `isHalftimeBreak`; the scoreboard also `<Redirect>`s there, so the
  scoreboard cannot be seen during the break and the modal's close button leaves for the dashboard.

`addGoalEvent` already clears `currentPointStartTime`, and `startPoint()` sets it, so "between
points" exists in the store as "the point timer has not started", without a name.

Advanced: `TrackerSurface` switches on `state.kind`; `between-points` renders
`HalftimeBetweenPointDisplay` during halftime and `BetweenPointDisplay` otherwise. Line selection
is a separate page reached from that surface.

## Behavior

Applies when `statTrackingEnabled`; line calling and the point timer already require it.
Score-only games keep today's one-tap flow between points, but use the halftime panel, which
replaces `halftime-modal` for every game.

- After every point, including the end of pre-game, the scoreboard shows the between-points panel.
  The line editor opens on its own only when the game starts with line calling on.
- The panel shows:
  - the score and game clock (already on the scoreboard)
  - the last point's outcome, duration, and who scored (from the line editor header and point
    summary modal)
  - timeouts for both teams, taken before the pull
  - **Start point**: calls `startPoint()` and shows the live scoreboard; with line calling on,
    **Set line** (opens `/line-editor`) takes its place until the line is confirmed or skipped
- Halftime: the same panel adds the halftime timer and first-half stats from `halftime-modal`.
  Start point ends the break (`useHalftimeTimer().handleContinue`).
- Undo stays available on the panel. Undoing the last goal returns to the live point it came from;
  at halftime that also leaves the break (`rederiveHalftimeAndTimeouts`).
- Basic games have no notes, so the panel has no note button.

## Change Surface

- `components/basic/scoreboard/LiveScoreboard.tsx`: dock the panel under the team halves in place
  of the live controls while between points; drop the `/point-summary-modal` and automatic `/line-editor` pushes. The
  `/halftime-modal` push stays until the halftime step.
- `app/(main)/(hub)/(game)/scoreboard.tsx`: remove the halftime `<Redirect>`.
- `components/basic/stat-entry/StatEntryOverlay.tsx`: record the goal only; a goal that decides the
  game finishes it from the scoreboard's goal handlers.
- New `components/basic/scoreboard/BetweenPointsPanel.tsx` (and a halftime variant), built from the
  content of `halftime-modal` and `point-summary-modal`.
- `app/(main)/line-editor.tsx`: drop the point-summary header and the `first-line` mode added for
  pre-game; confirm and skip return to the scoreboard.
- `app/(main)/pre-game-confirm.tsx`: start the game and go to the scoreboard; with line calling on,
  open `/line-editor` on top for the first line.
- Delete `app/(modals)/halftime-modal.tsx` and `app/(modals)/point-summary-modal.tsx` once nothing
  routes to them.
- Store: decide whether "between points" stays derived (`currentPointStartTime === null` and no
  pending stat entry) or gets a named field. Prefer derived, matching the project's derived-state
  rule; a named selector keeps call sites readable.
- Tests: `test/routes/ModalRoutes.test.tsx`, `test/routes/BasicGameRoutes.test.tsx`,
  `test/routes/LineEditors.test.tsx`, plus a scoreboard route test for the page.
- Maestro: `basic-line-calling`, `basic-timers`, `basic-game-clock`,
  `basic-game-format-end-early`, `basic-restart-resume`; check
  `select-line-and-pull` for basic use.

## Decisions

- Scoring waits for Start point; tapping a team half between points does nothing.
- The game clock keeps running between points.
- Halftime moves onto the page in its own commit, after the regular page ships.
- Restart: `currentPointStartTime` is persisted, so a game closed between points reopens on the
  page. A game in progress across the update with the point timer off has no start time for its
  live point, so it opens on the page mid-point; accepted as a one-time cost.
- Like advanced, setting the line never starts the point: with line calling on, Set line opens the
  line editor, confirming or skipping returns to the page, and Start point then starts the point.
  The page then offers Edit line (Set line after a skip).
- With stat tracking on, every point records its start time, even with the point timer off; the
  setting only hides the timer. Between points is derived (`selectIsBetweenPoints`): stat tracking
  on, game in progress, not in the halftime break, not decided, no point started
  (`currentPointStartTime === null`), and no pending stat entry.
- A goal that decides the game (the game total, or a team ahead with the hard cap expired) is
  saved and finished from the goal handler through `useFinishBasicGame`, and the scoreboard
  redirects to Game Complete, whose Undo Winning Point still works. The page shows "Game over" with
  a disabled "Saving…" while it saves (undo and timeouts are unavailable). A game that reached its
  total but is unsaved (a failed save, or the app reopened on one) shows Finish game.
- The hard cap never ends a game between points: the next point is still played, and its goal
  decides the game. A tied game at the cap plays universe point.
- The panel docks under the normal scoreboard, which keeps both team halves, their timeout dots,
  and the SettingsBar: it replaces the action bar and edit-line button, and holds the next point,
  the last point, a pending timeout, and Start point.
- Until halftime moves onto the page, `halftime-modal`'s Continue returns to the page, which
  offers Set line like any other point.
- Point durations show in every stat-tracking game; the point timer setting only shows or hides
  the live timer.
