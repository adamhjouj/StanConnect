/**
 * Stan CONNECT's colours, for styles a class can't reach: StyleSheet values, icon colours and native props.
 * `src/native/global.css` holds the same values for classes, so change both together.
 */
export const stan = {
  /** Text has three roles: ink, muted and faint. */
  ink: '#191635',
  muted: '#625d72',
  faint: '#77737f',
  /** Stan's indigo, from the app icon. White text on it and the colour itself on white both pass 4.5:1. */
  accent: '#4f56f6',
  /** The accent as a wash, and the hairline that goes with it. */
  tint: '#eeefff',
  tintLine: '#dcdeff',
  /** Stan's warm paper (see `palette.paper`). */
  page: '#faf8f4',
  surface: '#ffffff',
  soft: '#f1f1f3',
  line: '#e6e6e9',
  fieldLine: '#dcdce0',
  success: '#21664e',
  successTint: '#edf7f2',
  danger: '#af3152',
  dangerTint: '#fbedf1',
  /** Behind video and photos while they load. */
  night: '#131316',
} as const;

/**
 * Stan's wider palette, for colour beyond the one accent: tinted surfaces, section backgrounds, rank and status, charts.
 * Every value is taken from Stan's own products, not invented. Where each comes from:
 * - `icon*`: the app icon's gradient (`assets/stan-connect-icon.svg`).
 * - `primary*`, `mint*`, `gold*`, `flame*`, `coral*`, `sky*`, `orchid*`, `navy`, `silver`: stan.store's design tokens,
 *   the `--stan-*` custom properties in its stylesheet (primary, positive, yellow, orange, negative, cerulean/blue,
 *   purple, text-dark, gray-dark).
 * - `iris*`, `paper`, and the chart order: getstanley.ai's tokens (`--iris-*`, `--bg`, `--chart-*`).
 * - `stanley`, `dome`, `eyes`: sampled from Stanley's render and gifs (`assets/stanley-character.webp`, `assets/stanley/`).
 * Light tints are surfaces; strong colours are marks, bars and badges, with ink or white text by contrast.
 */
export const palette = {
  iconFrom: '#6d55ff',
  iconTo: '#3e69ff',
  primary: '#6355ff',
  primaryLight: '#ebebff',
  primarySoft: '#b5bcff',
  primaryDark: '#00106d',
  iris100: '#eceafe',
  iris300: '#c3bcff',
  iris500: '#8479ff',
  iris700: '#5a4ee0',
  stanley: '#7467ff',
  dome: '#dde5fe',
  eyes: '#020e6b',
  /** Stan's "positive": new, up, met, done. Text on its tint uses `mintDark`. */
  mint: '#22edc8',
  mintSoft: '#74fbe3',
  mintLight: '#e4fff9',
  mintDark: '#00554b',
  /** Stan's yellow: first place, streaks, highlights. Ink text on it. */
  gold: '#ffbb00',
  goldSoft: '#ffd875',
  goldLight: '#fff7e1',
  /** Stan's orange: heat, a hot streak, third place. */
  flame: '#f85918',
  flameSoft: '#ffdcce',
  flameLight: '#fff6f2',
  /** Stan's negative: down a place, an error. */
  coral: '#ff5050',
  coralLight: '#fff2f2',
  sky: '#5383ff',
  skyLight: '#d5ecff',
  skyFaint: '#f3f6fd',
  orchid: '#974597',
  orchidLight: '#fcdeff',
  /** Stan's dark text colour, for deep surfaces. */
  navy: '#131f60',
  /** Stan's gray-dark: second place. */
  silver: '#b5c2d5',
  silverLight: '#eef1f5',
  /** Stanley's site background, and the app's splash: a warm paper the page sits on. */
  paper: '#faf8f4',
} as const;

/** getstanley.ai's chart order, for series that need telling apart. */
export const chart = ['#8479ff', '#d05e48', '#3d7fb8', '#c2872a', '#3f9e6e'] as const;

/**
 * Colours for someone with no photo, picked from their name so they keep it on every screen: Stan's iris, mint,
 * orchid and sky tints with their own dark shades. Gold, silver and flame stay free for the leaderboard's medals.
 */
const personTones = [
  { fill: palette.iris100, ink: palette.iris700 },
  { fill: palette.mintLight, ink: palette.mintDark },
  { fill: palette.orchidLight, ink: palette.orchid },
  { fill: palette.skyLight, ink: palette.primaryDark },
] as const;

function hashed(text: string) {
  let hash = 0;
  for (const char of text.trim().toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash;
}

export function personTone(name: string) {
  return personTones[hashed(name) % personTones.length]!;
}

/** A creator's colour for their video covers, from their handle: one creator's videos look alike, the next one's don't. */
const creatorHues = [palette.iris500, palette.sky, palette.orchid, palette.mintDark, palette.flame] as const;
export function creatorHue(handle: string) {
  return creatorHues[hashed(handle.replace(/^@/, '')) % creatorHues.length]!;
}

/** stan.store's card shadow: violet-tinted, so a white card lifts off the paper without a grey smudge. */
export const lift = '0 1px 2px rgba(26, 20, 102, 0.06), 0 12px 24px -10px rgba(42, 31, 153, 0.15)';

const display = { fontFamily: 'PlusJakartaSans_800ExtraBold', fontWeight: 'normal' } as const;

/**
 * The type scale. Display sizes are PlusJakartaSans 800, the brand face; everything smaller is the system face.
 * Large titles and section titles lean in, as the brand's wordmark does.
 */
export const type = {
  largeTitle: { ...display, fontSize: 34, lineHeight: 40, letterSpacing: -1.2, color: stan.ink },
  title: { ...display, fontSize: 26, lineHeight: 31, letterSpacing: -0.8, color: stan.ink },
  section: { ...display, fontSize: 20, lineHeight: 25, letterSpacing: -0.45, color: stan.ink },
  /** A figure: a count, a time, a score. */
  figure: { ...display, fontSize: 22, lineHeight: 26, letterSpacing: -0.5, color: stan.ink, fontVariant: ['tabular-nums'] },
  /** Small caps over a group of rows. */
  overline: { fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase', color: stan.faint },
} as const;

/** The native bar's titles, in the brand face. */
export const barTitles = {
  headerLargeTitleStyle: { fontFamily: display.fontFamily, color: stan.ink },
  headerTitleStyle: { fontFamily: display.fontFamily, fontSize: 17, color: stan.ink },
} as const;
