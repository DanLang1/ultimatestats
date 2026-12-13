export interface ChangelogEntry {
  version: string;
  date: string;
  changes: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '2.8.0',
    date: 'Dec 13, 2026',
    changes: [
      'Basic games: added between points sheet instead of popups',
      'When sharing advanced games, you can include notes now',
    ],
  },
  {
    version: '2.7.0',
    date: 'Nov 29, 2026',
    changes: ['UI updates and basic games storage upgrade'],
  },
  {
    version: '2.6.0',
    date: 'Nov 6, 2026',
    changes: [
      'UI Updates for dashboard and saved games',
      'Tournaments, combined stats, and sharing all available from a single screen now',
      'Saved game page now shows games from one team at a time',
      'Added game flow graphs to stats page for single games, and point differential for combined view',
      'Upped combined share limit for games to 10',
    ],
  },
  {
    version: '2.5.0',
    date: 'Oct 14, 2026',
    changes: [
      'Added buttons for throwaway, goal, drop to advanced tracker. Gestures still work too!',
      'Updates for different device sizes and landscape',
    ],
  },
  {
    version: '2.4.1',
    date: 'Sep 23, 2026',
    changes: ['Bug fixes, UI updates'],
  },
  {
    version: '2.4.0',
    date: 'Sep 7, 2026',
    changes: [
      'Added redzone toggle to advanced tracker',
      'UI Updates for line tracking and stats',
      'Updated tutorials',
    ],
  },
  {
    version: '2.3.0',
    date: 'Aug 29, 2026',
    changes: [
      'Added notes to points and games',
      'Added throw classifications for advanced tracker (Huck/Backfield Turn)',
      'Added option to set line during halftime',
      'Added historic line editing from timeline for advanced/basic games',
      'Added event editing for advanced games from timeline',
      'Added O/D conversion percentages stat for advanced games',
    ],
  },
  {
    version: '2.2.2',
    date: 'Aug 17, 2026',
    changes: ['Fixing reduce motion animations for iOS'],
  },
  {
    version: '2.2.1',
    date: 'Aug 6, 2026',
    changes: ['Adding Sentry to debug rare ios startup issues'],
  },
  {
    version: '2.2.0',
    date: 'July 30, 2026',
    changes: [
      'Team Scrimmage mode (beta). Allows two-sided tracking for intra-team games',
      'Added pressure stat for defense (not a block, but defensive pressure causes a turn, +0.5 for plus minus)',
      'Added point +- stat (rough +- for point outcomes you played)',
      'Added optional flip stats (how often you win, if you choose O/D/Side)',
    ],
  },
  {
    version: '2.1.0',
    date: 'July 8, 2026',
    changes: [
      'Added option for roller pulls',
      'Added display to show passes/receptions between players',
      'Added score/gender ratio to line selection screen',
      'Made softcap/hardcap optional for advanced stat mode',
    ],
  },
  {
    version: '2.0.1',
    date: 'June 18, 2026',
    changes: ['Fixed bug with export to CSV for iOS'],
  },
  {
    version: '2.0.0',
    date: 'June 7, 2026',
    changes: [
      'Advanced Tracking Beta (now tracks passes, updated stats, and a preview of voice commands)',
      'Added jersey numbers for players (jersey numbers work best for voice tracking, names are less consistent)',
      'Added partner page for DH Ultimate',
    ],
  },
  {
    version: '1.9.1',
    date: 'March 31, 2026',
    changes: ['Start 2nd half early button available from GameInfo page (in case of halftime cap)'],
  },
  {
    version: '1.9.0',
    date: 'March 29, 2026',
    changes: [
      'IOS Release',
      'Updated tutorials',
      'Added showcase page (still in beta). Will act as library of stats for popular games.',
      'Misc bug fixes and UI updates',
    ],
  },
  {
    version: '1.8.0',
    date: 'March 14, 2026',
    changes: [
      'Added Tabs to help with navigation',
      'Reworked end game screen, app opens on dashboard if game is over now',
      'Added way for games to be added to tourneys, accessible from combined games screen',
      'Added a played at field for saved games',
      'Added lines to Game Timeline screen',
      'Game event time timestamp editable from Game Timeline screen',
      'Added points played strip to player stats',
      'Added recently played lines to line editor modal',
      'Added deselect all option for line editor',
      'Added setting to sort players by points played or alphabetically',
      'Many bug fixes',
    ],
  },
  {
    version: '1.7.0',
    date: 'March 1, 2026',
    changes: [
      'Tablet support for entire app',
      'Added screen orientation lock setting',
      'Added relative player stats / averages to player stats page',
      'Added time of possession to stats page if point timing is enabled',
      'Fixed few visual bugs on player stats page, revamped playing time section',
      'Game timeline now shows splits if point timing is enabled',
      'Game begin page now allows editing game settings directly',
      'Added team button on scoreboard to quickly make subs, check or edit lines',
      'Game to is now editable in the first half of a game',
    ],
  },
  {
    version: '1.6.0',
    date: 'February 16, 2026',
    changes: [
      'Portrait Mode Support for entire app',
      'Can now import a team directly from a USAU link',
      'Revamped game start modals into a single page',
      'Updated team page to allow bulk editing',
      'Added toasts after recording turnover events',
      'Added point length editing via Game Timeline',
    ],
  },
  {
    version: '1.5.1',
    date: 'February 9, 2026',
    changes: [
      'Fixing line preset bugs',
      'Editing a line now has option for injury sub (appends player to line), or replace (line was set incorrectly, replace all players)',
      'Halftime continue button no longer starts point timer automatically, making point timer more consistent',
      'Adjusted thresholds for defensive efficiency to show success color',
      'Added a reset point timer in Game Info',
      'Portrait mode available in Dashboard (easiest screen to support). Will look into migrating other screens, especially Scoreboard in the future',
    ],
  },
  {
    version: '1.5.0',
    date: 'February 8, 2026',
    changes: [
      'Added game and team sharing via links',
      'Added playing time stats when line calling is enabled',
      'Added handling to keep screen on while on scoreboard',
      'Added setting to allow recording assists first',
      'Added an "Unknown" option for stat entry in case you didnt see who scored',
      'Added a "Cancel" option during stat entry in case score/turn was unintended',
      'Fixed a soft cap bug allowing game to score to reach over the original value',
      'Fixed a bug where canceling out of stat entry was not appending to game events',
      'Misc bug fixes with line presets',
    ],
  },
  {
    version: '1.4.0',
    date: 'February 5, 2026',
    changes: [
      'Added line management - enable in settings and set lines from the team management screen',
      'Added bulk delete and filters/search for saved games',
    ],
  },
  {
    version: '1.3.0',
    date: 'January 28, 2026',
    changes: [
      'Added timeouts to game events, they now show in game timeline and can be restored by pressing undo',
      'Added popup modal when timeout is taken with timer',
      'Added timeout counter to the floating action bar',
    ],
  },
  {
    version: '1.2.0',
    date: 'January 24, 2026',
    changes: [
      'Added gender ratio tracking for Ratio Rule A (ABBA) format',
      'Added FMP/MMP coloring to players, customizable from settings',
      'Added optional point timer for tracking point duration',
      'Added avg point duration and other timing related stats when point timer is used',
      'Added event timestamps in game timeline, made more events editable',
      'Revamped game info screen to show current point length, gender ratio, and other info',
      'Added custom numeric input for game to, hard cap, and soft cap in Settings',
    ],
  },
  {
    version: '1.1.0',
    date: 'January 17, 2026',
    changes: [
      'Added halftime modal',
      'Added event editing in timeline (long press events with a border)',
      'Game timeline now tracks each event during a point instead of only after a point is scored',
      'Made 50/50 badges longer to show both player names',
      'Team name can now be edited during a game',
      'Added FMP/MMP designation to players, can be set in the roster management screen. Currently no stats attached to this, but allows it in the future',
      'Starting a new game from settings now takes you directly to the begin game modal',
    ],
  },
  {
    version: '1.0.2',
    date: 'January 11, 2026',
    changes: [
      'Added dashboard menu with more pages',
      'Updated team/roster management',
      'Updated begin game modal',
    ],
  },
  {
    version: '1.0.1',
    date: 'January 9, 2026',
    changes: [
      'Added PDF export for game stats (limited details for now, will add more later)',
      'Fixed rapid tap scoring bug',
      'Improved halftime/timeout settings',
    ],
  },
  {
    version: '1.0.0',
    date: 'January 5, 2026',
    changes: [
      'Initial release',
      'Basic scoreboard with customizable colors',
      'Stat tracking with per-player analytics',
      'CSV export functionality',
      'Team roster management',
    ],
  },
];
