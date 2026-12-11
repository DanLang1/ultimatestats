---
name: u-stat-ui-design
description: Design, implement, restyle, or review U-Stat React Native and Expo user interfaces in the app's calm, result-first visual direction. Use for screens, modals, lists, cards, stats sections, tracker controls, analytics views, responsive layouts, styling, interaction design, and visual polish, including requests to "modernize", "clean up", "unify", or "remove the boxy look" and migrations of older bordered or outlined UI. Prefer existing project patterns and alert the user with evidence before introducing a new UI architecture, library, or platform convention.
---

# U-Stat UI Design

U-Stat is moving from bordered, boxy, uppercase-captioned UI toward a calmer style where hierarchy,
whitespace, and a few meaningful colors do the work. The Saved Games list is the reference
implementation. Build new UI in this direction, and migrate older surfaces one at a time.

## Start from the current product

Read `docs/README.md` and the domain docs it routes to; for screen or modal work, also
`docs/ui-patterns.md` and `docs/responsive-layout.md`. Inspect the target file and nearby components
before designing. For current implementation examples, see
[references/current-patterns.md](references/current-patterns.md) and the relevant `advancedTracking`
folders. Treat existing code as evidence of convention, not as permission to copy every historical
detail.

## Extend the design language with purpose

- Reuse the existing component, hook, layout, navigation, and styling patterns when they satisfy the
  requirement. Extend an existing primitive before creating a parallel component family.
- Keep the app's font family, semantic palette, and interaction language. Existing density is not a
  requirement to preserve.
- Keep a feature change focused; do not silently turn it into a design-system migration.

Introduce a new pattern only when the existing one cannot satisfy a stated requirement, official
React Native, Expo, or library documentation deprecates it, it causes a demonstrated correctness,
accessibility, performance, or maintainability problem, or an approved new dependency changes the
best approach. Then tell the user what is insufficient, cite the evidence, and describe the
migration impact; keep a broader migration separate unless the change requires it.

## Principles

Principles 1–8 come from decisions the user made while redesigning Saved Games.

1. **Every element earns its place.** Remove information that repeats on every item or that another
   element already says. Saved Games dropped the points count, the "Advanced" outlined badge, the
   footer divider, and the "Team by X" margin line once the colored score carried the result.
   Label only the exception: row subtitles say "Basic" or "Scrimmage" but never the default
   "Advanced", and drop the time when a day header already dates the row.
2. **Lead with the result, give numbers context.** Put the thing people scan for first. A bare
   number is weaker than a number with a comparison or meaning (a result-colored score, or "4 of 12
   broken" instead of "4/12").
3. **Color with intent, once per meaning.** Green/red mean win/loss (or good/bad). Use one colored
   element per meaning in a row; don't repeat the same signal in a second color. Results with no
   side to credit stay neutral: tie and scrimmage scores are uncolored.
4. **No outlines; at most one surface.** Prefer a single borderless filled surface
   (`palette.overlay05` or the analytics card tokens) over outlined boxes. Never nest a box inside a
   box. Inside a surface, separate rows with a hairline (`palette.overlay08`) or spacing only.
   Show selection with a tint (`palette.accentOverlay10`), not a border.
5. **Group repeated items; don't card each one.** Lists of similar items become grouped rows under a
   section header that summarizes the group (Saved Games groups by day, with that day's record
   when it has more than one game).
6. **Rank the hierarchy.** Give a section a primary, secondary, and tertiary tier instead of a grid of
   equal-weight numbers. Larger type for the one or two headline metrics, small type for raw counts.
7. **Sentence case for content.** Dates, labels, and metadata use normal case ("Sat, Oct 3, 2026",
   "Oct 3, 2026 · Basic"). Do not change uppercase screen titles or tracker chrome without asking;
   that is a broader decision.
8. **Small typographic care.** Use `fontVariant: ['tabular-nums']` for scores and stats, thin spaces
   (` `) around a score dash so "13 – 10" doesn't read as one number, and truncate the least
   important name first.

## Broader approaches

Most redesigns end up with less than they started with; a change that only adds is suspect.

- **Space by relationship.** Use a small scale tied to how related two things are: about 4pt between
  an input and its helper text, 8pt between a heading and its caption, 12–16pt between fields, 24pt
  between groups, and roughly 40pt of container padding on forms and sheets. Whitespace groups
  things; borders should not be needed for it.
- **One alignment edge.** Left-align multi-line text and stacked content to a single edge. Pair a
  value with its action on one row (a total and its button) instead of stacking centered blocks.
- **Words are UI.** Buttons are a specific verb + noun ("Delete game", "Start point", "Save
  roster"), never "Yes", "OK", or "Submit". Confirmations title the action ("Delete 3 games?"), say
  the consequence in one short line ("This can't be undone"), and use a side-by-side cancel plus a
  specific destructive button. A discard prompt offers "Keep editing" and "Discard". Keep field
  labels visible above inputs, write placeholders as instructions ("Enter team name…") rather than
  "e.g." examples, and use sentence case for buttons and labels.
- **Visible controls first; gestures are shortcuts.** Every action needs a visible entry point.
  Long press, swipes, and one-time hints only speed up something a button already offers. Header
  actions like "Select"/"Cancel" (the iOS convention) go through `ResponsiveHeaderActions` with
  `inlineStyle: 'text'`, plus an `accessibilityLabel` when the word needs context ("Select games").
  Keep icons for glyphs everyone reads the same way, like share.
- **Spend emphasis deliberately.** One filled primary action per view. Secondary actions are tonal:
  a borderless `palette.accentOverlay15` fill with accent text, so the tap target stays obvious
  without an outline. Text-only (ghost) styling is for header actions. Red only on the destructive
  action itself. At most one highlighted surface per card (a winner's row, a colored header).
- **Similar things look identical.** Items of the same kind share exact styling; a repeated leading
  visual (letter, icon, avatar) gives a list a column to scan. Paired buttons share a minimum width.
  Nested corners follow outer radius = inner radius + padding. Use one icon family consistently.
- **Readable labels, not only readable numbers.** Prefer larger, semibold labels and meaningful
  section titles over tiny uppercase captions. The analytics summary's base sizes (26 values, 13
  labels, 15 section headings, scaled through `scaleBySizeClass`) are a starting point. Allow
  wrapping rather than shrinking important text to fit.
- **Keep the useful summary visible; disclose detail on demand.** The flip card shows flips won and
  results by starting possession up front, with choice breakdowns behind a collapsed Details
  expander (`components/advancedTracking/OpeningSetupStats.tsx`). Use a labeled chevron control with
  a tap target at least 44pt high, expanded accessibility state, and pressed feedback; hide it when
  there is nothing to reveal. Keep information needed for a live tracking decision visible.
- **Design against real content.** Check layouts with realistic, varied names, long team names,
  ties, zeros, and many items. Shorten long names where a short form is clear.
- **Motion explains structure.** Stagger entrances by importance with subtle 200–1000ms easing. Name
  the transition type: context (content changes, layout stays), drill (into a deeper level), or
  continuity (an element morphs into the next screen). Keep motion out of the live tracker's
  critical path; tracker surfaces are optimized for fast, repeatable use under game conditions.
- **Dark mode is the last check.** Re-check every redesign in dark mode and tone down saturated
  fills, including user-picked team colors, so they don't glare.

## Sports-specific rules

- **Perspective must be explicit.** W/L is relative to the tracked team: show both teams, tracked
  team first at full weight, opponent muted. Never show W/L beside only the opponent's name unless
  the screen is scoped to one team named in its title.
- **Scrimmages have no result** (`isScrimmage`): both sides at full weight, a "Scrimmage" subtitle,
  a neutral score, and no effect on records (`formatRecord` counts them separately). Scrimmage side
  labels are not team names.
- **Records only for one team.** Hide an aggregate record when grouped games span more than one
  tracked team; a combined record would credit neither.
- **Our score carries the result color** (`palette.success` / `palette.danger`, opponent muted). No
  W/L/T/S letter; the accessibility label names the winner in words.

## Implementation conventions

- Target iOS and Android only; there is no web target.
- Use `ThemedText`, `ThemedView`, `useTheme()`, semantic palette tokens, and `Fonts`.
- Use `useLayout()`, size-class helpers, and the responsive style-factory conventions from
  `docs/responsive-layout.md`.
- Keep substantial style definitions in `StyleSheet.create`, normally through a `createStyles`
  function below the component when styles depend on layout or palette inputs. One component per
  file; extract a row component when a list item grows.
- Put a surface's background, padding, and rounded corners on its containing `View` and keep the
  inner `Text` style typographic: a rounded surface style reused on unpadded `Text` clipped the
  first letter of section titles on both platforms.
- Preserve existing accessibility labels, test IDs, touch targets, and gesture semantics. Add stable
  test IDs when a user-facing flow needs device automation.

## Reference implementation

- `components/view-stats/SavedGamesList.tsx` — day grouping (`groupGamesByDay`), section header with
  record on multi-game days (`formatRecord` in `lib/gameListUtils.ts`), one shared surface per group.
- `components/view-stats/SavedGameResultRow.tsx` — matchup title, result-colored score, selection
  tint, and an accessibility label that names the winner in words.
- `components/view-stats/StatsGrid.tsx` (`summary`) — larger unboxed metrics.

## Migrating an older surface

1. **Inventory** the old patterns in the target area:
   `rg -n "borderWidth: 1|borderColor: palette.overlay10|textTransform: 'uppercase'|statsHeaderBg" <path>`.
   Also look for a card per repeated item, nested `overlay05` surfaces, duplicated color signals,
   and outlined secondary buttons.
2. **Screenshot before** in the iOS Simulator (dark theme first).
3. **Propose.** For anything beyond a direct application of the principles, show the user one or
   two options (a quick inline mockup is fine) and ask before building. Keep each change small
   enough to review in one sitting; don't sweep several screens at once.
4. **Fix tests deliberately.** Route tests often find items with `getByText` on exact strings.
   Nested `<Text>` makes each inner string its own match, while the outer node matches the joined
   string (a score "5–3" matches `/^\d+–\d+$/`). Prefer stable `testID`s for summary values.
   Maestro flows tap by accessibility label regex; update `.maestro/tests/*` when a label changes.
5. **Verify.** `npm run check` and the affected Jest suites, then the simulator: dark and light
   themes, selection mode, long names, ties, scrimmages, and portrait and landscape at the supported
   size classes. For advanced-tracker flow changes, use `$maestro-advanced-tracker`. Send the user
   before/after screenshots.

## Open decisions (ask, don't assume)

- **Stats section shells.** The user prefers defined section surfaces over fully containerless
  sections. Whether the title sits in a header band or inside the surface as a muted label is not
  settled; show both before changing `StatsSectionCard`.
- **Screen titles and tracker chrome.** Uppercase screen headers and the live tracker's dense
  controls are out of scope unless the user asks.

## Known migration targets

- `components/view-stats/StatsSectionCard.tsx` — header bands and outlined section cards.
- The "Played at" and "Game notes" cards at the top of game stats.
- The game stats header: shorter team names, a sentence-case date, and a single primary action.
- Confirmation dialogs that still say "Are you sure" (`rg -n "Are you sure" app components hooks`).
- New-game, roster, and tournament forms: relationship-based spacing, visible labels, and
  instructional placeholders.
- Outlined secondary buttons, which become tonal.
- Content captions using `textTransform: 'uppercase'` (screen titles and tracker chrome stay until
  the user decides otherwise).
