# Basic Between-Points Panel: Halftime

> **Status**: The regular between-points panel is implemented. Halftime still uses
> `halftime-modal`.

## Goal

Make halftime a variant of the between-points panel (`BetweenPointsPanel`), so the scoreboard stays
visible during the break and `halftime-modal` can be deleted.

## Today

- A halftime goal pushes `/halftime-modal` from `LiveScoreboard`, and the scoreboard route
  `<Redirect>`s there during the break. The scoreboard cannot be seen during the break, and the
  modal's close button leaves for the dashboard.
- The modal's Continue returns to the between-points panel, which offers Set line like any other
  point.

## Behavior

- During the halftime break the panel adds the halftime timer and first-half stats from
  `halftime-modal`. Start point ends the break (`useHalftimeTimer().handleContinue`).
- Score-only games use the halftime panel too, since it replaces the modal for every game. They
  keep their one-tap flow between other points.
- Undo stays available. Undoing the last goal at halftime returns to the live point and leaves the
  break (`rederiveHalftimeAndTimeouts`).

## Change Surface

- `components/basic/scoreboard/LiveScoreboard.tsx`: drop the `/halftime-modal` push and show the
  halftime variant of the panel.
- `app/(main)/(hub)/(game)/scoreboard.tsx`: remove the halftime `<Redirect>`.
- Delete `app/(modals)/halftime-modal.tsx` once nothing routes to it.
- `selectIsBetweenPoints` excludes the halftime break today.

## Accepted Cost

`currentPointStartTime` is persisted, so a game closed between points reopens on the panel. A game
that was in progress across the update with the point timer off has no start time for its live
point, so it opens on the panel mid-point; accepted as a one-time cost.
