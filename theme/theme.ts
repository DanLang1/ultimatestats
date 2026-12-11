// =============================================================================
// PALETTE
// Components read colors from `useTheme().palette`; never branch on themeMode (lint enforces it).
// Tokens are named for their role (`textMuted`, `divider`), never for a shade, because the shade
// differs per theme. A token means the same thing in both themes: `text` is the main text color
// on `background` whichever theme is active. To add a color, reuse a role if one fits; otherwise
// add a role to `Palette` and give it a value in both darkPalette and lightPalette, or in
// sharedColors when it is the same in both themes. Add a token named for one component only when
// no role fits.
// =============================================================================

// Shades the palettes are built from (Tailwind names). Not exported: components use roles.
const white = '#FFFFFF';
const black = '#000000';
const slate = {
  50: '#F8FAFC',
  100: '#F1F5F9',
  200: '#E2E8F0',
  300: '#CBD5E1',
  400: '#94A3B8',
  500: '#64748B',
  600: '#475569',
  800: '#1E293B',
  900: '#0F172A', // Deep Navy, the app's base color
} as const;
const blue = { 500: '#3B82F6', 600: '#2563EB' } as const;
const emerald = { 500: '#10B981', 600: '#059669' } as const;
const rose = { 500: '#F43F5E' } as const;
const red = { 600: '#DC2626' } as const;
const amber = { 500: '#F59E0B', 600: '#D97706' } as const;
const indigo = { 500: '#6366F1', 600: '#4F46E5' } as const;
const fuchsia = { 600: '#C026D3', 700: '#A21CAF' } as const;
const steel = '#3A506B'; // muted slate blue
const discordBlurple = '#5865F2';
const dhYellow = '#FBBF24';

/** `alpha('#3B82F6', 0.1)` is `'rgba(59,130,246,0.1)'`. */
function alpha(hex: string, opacity: number) {
  const channel = (start: number) => parseInt(hex.slice(start, start + 2), 16);
  return `rgba(${channel(1)},${channel(3)},${channel(5)},${opacity})`;
}

/** Every color token, with a value in each theme. */
export type Palette = {
  // Core
  /** Screen and modal background. */
  background: string;
  /**
   * Alert dialogs, action menus and loading cards that float above a screen or sheet. Sheets and
   * modals themselves use `background`.
   */
  elevatedBg: string;
  /** Primary interactive color. */
  accent: string;
  /** Positive stats, goals. */
  success: string;
  /** Negative stats, errors. */
  danger: string;
  /** Turnovers, caution. */
  warning: string;
  /** Informational and undo toasts. */
  neutral: string;

  // Text
  /** Main text on `background`; ThemedText's default color. */
  text: string;
  /** Labels, placeholders, hints, and de-emphasized detail. */
  textMuted: string;
  /** Text on `accent` and other colored buttons and banners. */
  textOnAccent: string;
  textOnAccentMuted: string;

  // Borders and backgrounds
  /** A clearly visible border or separator, such as around inputs or under a header. */
  border: string;
  /** A separator fainter than `border`, such as the tab bar's top edge. */
  divider: string;
  /** Input fields; light in both themes. */
  inputBg: string;
  /** Text in inputs; dark in both themes. */
  inputText: string;
  statsCardBg: string;
  statsHeaderBg: string;
  /** Use with opacity. */
  shadow: string;
  /** Status bar and safe-area insets; navy in both themes. */
  chrome: string;
  /** Floating bars. */
  glassBg: string;
  /** Backdrop behind a modal. */
  overlayModal: string;

  // Interactive states
  /** Icon and label of the active hub tab. */
  activeTabText: string;
  /** Background of the active hub tab. */
  activeTabBg: string;
  /** Outlined button for a minor action, such as Cancel or Back in stat entry. */
  outlineButtonBg: string;
  outlineButtonBorder: string;
  outlineButtonText: string;

  // Component surfaces
  trackerActionCardBg: string;
  trackerActionCardBorder: string;
  timelineLineupChipBg: string;
  timelineLineupChipBorder: string;
  /** The opponent's possession nodes in the advanced timeline. */
  opponentNode: string;

  // Overlays that contrast with the screen: white in dark, black in light.
  // The number is the opacity.
  overlay05: string;
  overlay08: string;
  overlay10: string;
  overlay15: string;
  overlay20: string;

  // Black overlays in both themes; the number is the opacity
  overlayDark40: string;
  overlayDark60: string;
  overlayDark70: string;
  /** Game overlay screens (halftime, timeout). */
  overlayDark88: string;

  // Tints: a color at low opacity, used as a background behind text or an icon
  accentTint: string;
  /** Tonal button fill (secondary actions). */
  accentTintStrong: string;
  accentTintBorder: string;
  dangerTint: string;
  dangerTintStrong: string;
  successTint: string;
  successTintStrong: string;
  warningTint: string;
  warningTintStrong: string;
  /** Indigo badge behind accent text, such as the THROWER badge. */
  badgeBg: string;

  // Playing time (player gender colors come from settings, not the palette)
  /** D-line accent in playing time. */
  dLineAccent: string;

  // Brands
  discordBg: string;
  discordText: string;
  discordTextMuted: string;
  dhYellow: string;
  dhBlack: string;
  dhYellowTint: string;
  dhButtonText: string;
};

/** Tokens with the same value in both themes. */
const sharedColors = {
  textOnAccent: white,
  textOnAccentMuted: alpha(white, 0.7),
  inputBg: slate[100],
  inputText: slate[900],
  shadow: black,
  chrome: slate[900],

  overlayDark40: alpha(black, 0.4),
  overlayDark60: alpha(black, 0.6),
  overlayDark70: alpha(black, 0.7),
  overlayDark88: alpha(black, 0.88),

  discordBg: discordBlurple,
  discordText: white,
  discordTextMuted: alpha(white, 0.7),
  dhYellow,
  dhBlack: '#010101',
  dhYellowTint: alpha(dhYellow, 0.2),
  dhButtonText: black,
} as const;

/** Midnight Electric: navy screens with electric blue accents. */
export const darkPalette: Palette = {
  ...sharedColors,

  // Core
  background: slate[900],
  elevatedBg: steel,
  accent: blue[500],
  success: emerald[500],
  danger: rose[500],
  warning: amber[500],
  neutral: slate[500],

  // Text
  text: white,
  textMuted: slate[400],

  // Borders and backgrounds
  border: slate[200],
  divider: alpha(white, 0.1),
  statsCardBg: '#182338',
  statsHeaderBg: '#2B3C55',
  glassBg: alpha(slate[900], 0.92),
  overlayModal: alpha(black, 0.6),

  // Interactive states
  activeTabText: white,
  activeTabBg: alpha(blue[500], 0.15),
  outlineButtonBg: alpha(white, 0.08),
  outlineButtonBorder: alpha(white, 0.2),
  outlineButtonText: white,

  // Component surfaces
  trackerActionCardBg: slate[800],
  trackerActionCardBorder: alpha(white, 0.15),
  timelineLineupChipBg: alpha(white, 0.1),
  timelineLineupChipBorder: alpha(white, 0.2),
  opponentNode: steel,

  // Overlays
  overlay05: alpha(white, 0.05),
  overlay08: alpha(white, 0.08),
  overlay10: alpha(white, 0.1),
  overlay15: alpha(white, 0.15),
  overlay20: alpha(white, 0.2),

  // Tints
  accentTint: alpha(blue[500], 0.1),
  accentTintStrong: alpha(blue[500], 0.15),
  accentTintBorder: alpha(blue[500], 0.3),
  dangerTint: alpha(rose[500], 0.1),
  dangerTintStrong: alpha(rose[500], 0.25),
  successTint: alpha(emerald[500], 0.1),
  successTintStrong: alpha(emerald[500], 0.25),
  warningTint: alpha(amber[500], 0.1),
  warningTintStrong: alpha(amber[500], 0.15),
  badgeBg: alpha(indigo[500], 0.2),

  // Playing time
  dLineAccent: fuchsia[600],
};

/** High visibility for outdoor use: bright backgrounds, dark text, darker accents. */
export const lightPalette: Palette = {
  ...sharedColors,

  // Core
  background: white,
  elevatedBg: slate[200],
  accent: blue[600],
  success: emerald[600],
  danger: red[600],
  warning: amber[600],
  neutral: slate[600],

  // Text
  text: slate[900],
  textMuted: slate[500],

  // Borders and backgrounds
  border: slate[300],
  divider: slate[200],
  statsCardBg: slate[100],
  statsHeaderBg: '#DCE5F0',
  glassBg: alpha(white, 0.95),
  overlayModal: alpha(black, 0.3),

  // Interactive states
  activeTabText: blue[600],
  activeTabBg: alpha(blue[600], 0.1),
  outlineButtonBg: slate[50],
  outlineButtonBorder: slate[500],
  outlineButtonText: slate[900],

  // Component surfaces
  trackerActionCardBg: white,
  trackerActionCardBorder: slate[200],
  timelineLineupChipBg: white,
  timelineLineupChipBorder: slate[300],
  opponentNode: slate[200],

  // Overlays
  overlay05: alpha(black, 0.05),
  overlay08: alpha(black, 0.08),
  overlay10: alpha(black, 0.1),
  overlay15: alpha(black, 0.15),
  overlay20: alpha(black, 0.2),

  // Tints
  accentTint: alpha(blue[600], 0.1),
  accentTintStrong: alpha(blue[600], 0.15),
  accentTintBorder: alpha(blue[600], 0.3),
  dangerTint: alpha(red[600], 0.1),
  dangerTintStrong: alpha(red[600], 0.15),
  successTint: alpha(emerald[600], 0.1),
  successTintStrong: alpha(emerald[600], 0.15),
  warningTint: alpha(amber[600], 0.1),
  warningTintStrong: alpha(amber[600], 0.15),
  badgeBg: alpha(indigo[600], 0.2),

  // Playing time
  dLineAccent: fuchsia[700],
};

// =============================================================================
// FONTS
// =============================================================================

export const Fonts = {
  regular: 'Inter-Regular',
  semiBold: 'Inter-SemiBold',
  bold: 'Inter-Bold',
  extraBold: 'Inter-ExtraBold',
  black: 'Inter-Black',
} as const;

// =============================================================================
// TUTORIAL COLORS
// Fixed demo team colors used in the interactive tutorial scoreboard.
// Not palette tokens — these don't vary by theme.
// =============================================================================

export const TutorialColors = {
  team1Bg: '#1A3A7A', // USA navy
  team2Bg: '#C41E3A', // Canada red
} as const;
