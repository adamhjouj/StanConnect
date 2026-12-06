/**
 * Stan CONNECT's colours, type, shadows and shapes, for styles a class can't reach: StyleSheet values, icon colours and
 * native props. `src/native/global.css` holds the same colours for classes, so change both together.
 *
 * Every value comes from Stan's own products, as recorded in `docs/ui-revamp/STAN_SYSTEM.md`, which names where each one
 * is used there. Nothing here is invented. "admin" is admin.stan.store, Stan's product; "home" is stan.store's site.
 */

/** Stan's brand purple and its scale (admin `--color-stan-50…950`). 500 is the Stan colour. */
export const brand = {
  50: '#f5f7ff',
  100: '#e9ecff',
  200: '#ced4ff',
  300: '#a1a9ff',
  400: '#7675ff',
  500: '#6355ff',
  600: '#5536f5',
  700: '#492ad8',
  800: '#3c29a3',
  900: '#332689',
  950: '#241d47',
} as const;

export const stan = {
  /** Navy, Stan's text colour on light surfaces (`--stan-text-dark-color`). 15:1 on white. */
  ink: '#131f60',
  /** Secondary text (`--stan-blue-5`): 6.1:1 on white, 5.5:1 on the page. */
  muted: '#48638c',
  /** Tertiary text, on white only (admin `--color-global-grey-60-stan`, 4.5:1). */
  faint: '#6875a1',
  /** Stan's purple (`--color-stan-500`): surfaces, the brand's buttons and links. White on it is 4.9:1. */
  accent: brand[500],
  /** Brand text on a brand tint, where the purple itself would be too light (`--color-stan-700`). */
  accentInk: brand[700],
  /** The brand as a light fill, and the line that goes with it (`--color-stan-100`, `-200`). */
  tint: brand[100],
  tintLine: brand[200],
  /** The page under cards: Stan's grey section colour (`--stan-gray-soft-color`). */
  page: '#f2f4f8',
  surface: '#ffffff',
  /** Fills, tracks and filled fields (`--stan-gray-primary-color`). */
  soft: '#eef1f5',
  /** Hairlines (`--stan-gray-strike-color`) and field borders (home `--line`). */
  line: '#dae0ea',
  fieldLine: '#dddfe7',
  /** Text and fills for good news (`--stan-positive-dark-color`, `-light-color`). */
  success: '#00554b',
  successTint: '#e4fff9',
  /** Errors (admin `--color-red-700`, `--stan-negative-light-color`). */
  danger: '#c51414',
  dangerTint: '#fff2f2',
  /** Behind video and photos while they load (`--color-stan-950`). */
  night: brand[950],
  /** The one primary action: Stan's mint pill with navy text (home `--sx-mint`). 11.6:1. */
  cta: '#30ffb4',
  ctaInk: '#131f60',
  /** Text on the purple surface. Secondary text there is `onBrandSoft` (`--color-stan-100`), at 17pt and up only. */
  onBrand: '#ffffff',
  onBrandSoft: brand[100],
  /** Cream cards (admin `--color-global-yellow-10`; the hero's course card measures #fff9eb). */
  cream: '#fff9e6',
  /** The rounded block behind a key word (getstanley.ai, measured #e3e0ff). */
  highlight: '#e3e0ff',
} as const;

/**
 * Stan's secondary colours: rank, status, charts and people. Light tints are surfaces; strong colours are marks, bars
 * and badges, with navy or white text by contrast.
 */
export const palette = {
  /** Stan's purple and its named tints (`--stan-primary-*`). */
  primary: brand[500],
  primaryLight: '#ebebff',
  primarySoft: '#b5bcff',
  primaryDark: '#00106d',
  /** getstanley.ai's `--iris-*`, Stanley's purples. */
  iris100: '#eceafe',
  iris300: '#c3bcff',
  iris500: '#8479ff',
  iris700: '#5a4ee0',
  /** Stan's "positive": new, up, met, done (`--stan-positive-*`). Text on its tint uses `mintDark`. */
  mint: '#22edc8',
  mintSoft: '#74fbe3',
  mintLight: '#e4fff9',
  mintDark: '#00554b',
  /** Stan's yellow (`--stan-yellow-*`): first place, ratings, the hand-drawn ring. Navy text on it. */
  gold: '#ffbb00',
  goldSoft: '#ffd875',
  goldLight: '#fff7e1',
  /** Stan's orange (`--stan-orange-*`): heat, third place. */
  flame: '#f85918',
  flameSoft: '#ffdcce',
  flameLight: '#fff6f2',
  /** Stan's negative (`--stan-negative-*`): down a place, price-off tags. */
  coral: '#ff5050',
  coralLight: '#fff2f2',
  /** Stan's blues (`--stan-blue-4`, `--stan-cerulean-1`, `--stan-blue-8`): the sky highlighter. */
  sky: '#5383ff',
  skyLight: '#d5ecff',
  skyFaint: '#f3f6fd',
  /** Stan's purple-1 and -2: orchid. */
  orchid: '#974597',
  orchidLight: '#fcdeff',
  /** Stan's navy (`--stan-text-dark-color`). */
  navy: '#131f60',
  /** Stan's gray-dark and gray-primary: second place, tracks. */
  silver: '#b5c2d5',
  silverLight: '#eef1f5',
} as const;

/** getstanley.ai's chart order (`--chart-1…5`), for series that need telling apart. */
export const chart = ['#8479ff', '#d05e48', '#3d7fb8', '#c2872a', '#3f9e6e'] as const;

/**
 * Colours for someone with no photo, picked from their name so they keep it on every screen: Stan Community's pastel
 * initials tiles, in Stan's iris, mint, orchid and sky tints with their own dark shades.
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

/**
 * The face of someone whose photo can't be shown: a glossy bubble in one of Stan's colours, lit from the top left like
 * Stan's bubble badges, with their initials in white, or navy where white would not read. Picked from their name, so they
 * keep it on every screen.
 */
const faceTones = [
  { from: brand[400], to: brand[600], ink: '#ffffff' },
  { from: palette.mintSoft, to: palette.mint, ink: palette.mintDark },
  { from: brand[300], to: palette.sky, ink: '#ffffff' },
  { from: palette.iris500, to: palette.orchid, ink: '#ffffff' },
  { from: palette.goldSoft, to: palette.gold, ink: palette.navy },
  { from: palette.flame, to: palette.coral, ink: '#ffffff' },
] as const;

export function faceTone(name: string) {
  return faceTones[hashed(name.replace(/^@/, '')) % faceTones.length]!;
}

/** A creator's colour for their covers and tiles, from their handle: one creator's look alike, the next one's don't. */
const creatorHues = [brand[500], palette.sky, palette.orchid, palette.mintDark, palette.flame] as const;
export function creatorHue(handle: string) {
  return creatorHues[hashed(handle.replace(/^@/, '')) % creatorHues.length]!;
}

/** Stan's shadows, exactly as their CSS writes them. */
export const shadow = {
  /** A card on the page (home `--card-shadow`): violet, long and soft. */
  card: '0 1px 2px rgba(26, 20, 102, 0.06), 0 12px 24px -10px rgba(42, 31, 153, 0.15), 0 32px 56px -24px rgba(42, 31, 153, 0.2)',
  /** Something small that floats: a badge, a chip (home `--sh`). */
  soft: '0 2px 7px rgba(99, 85, 255, 0.04), 0 14px 28px -10px rgba(77, 61, 242, 0.13)',
  /** A purple button (home `.sx-meet-ask`). */
  brand: '0 12px 28px rgba(99, 85, 255, 0.18)',
  /** A card on the purple surface: a deeper violet so it lifts off colour (home `.storefront` hover). */
  onBrand: '0 2px 7px rgba(99, 85, 255, 0.16), 0 18px 32px -10px rgba(36, 29, 71, 0.45)',
} as const;
/** The default card shadow, under the name earlier passes used. */
export const lift = shadow.card;

/** Stan's gloss: the purple button and hero gradient (home `--gloss`), top to bottom. */
export const gloss = ['#8377ff', '#6355ff', '#4d3df2'] as const;
export const glossLocations = [0, 0.45, 1] as const;

/** Corner radii from Stan's components. */
export const radius = {
  /** Inputs (admin, 10–12px). */
  field: 12,
  /** Tiles inside a card (`--radius-rung-card`). */
  tile: 16,
  /** Cards (getstanley.ai `--radius-card`). */
  card: 20,
  /** Big cards and sheets (the pricing card's 28px). */
  large: 28,
  pill: 999,
} as const;

/** Plus Jakarta Sans, Stan's face, in the weights the app loads. Paragraph text stays in the system face. */
export const font = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  heavy: 'PlusJakartaSans_800ExtraBold',
  /** The one emphasised word in a headline, as Stan's hero sets "the *easiest* way". */
  heavyItalic: 'PlusJakartaSans_800ExtraBold_Italic',
} as const;

const heavy = { fontFamily: font.heavy, fontWeight: 'normal' } as const;
const bold = { fontFamily: font.bold, fontWeight: 'normal' } as const;

/**
 * The type scale, from Stan's: display in 800 with tight tracking (−0.021em, the hero's), names and buttons in 700,
 * small uppercase labels in 800 as on the bubble badges. Colours default to navy; on the purple surface use `onBrand`.
 */
export const type = {
  largeTitle: { ...heavy, fontSize: 34, lineHeight: 40, letterSpacing: -0.7, color: stan.ink },
  title: { ...heavy, fontSize: 26, lineHeight: 31, letterSpacing: -0.55, color: stan.ink },
  section: { ...heavy, fontSize: 20, lineHeight: 25, letterSpacing: -0.4, color: stan.ink },
  /** A person's or a group's name in a row or card (creator cards: PJS 700). */
  name: { ...bold, fontSize: 16, lineHeight: 21, letterSpacing: -0.1, color: stan.ink },
  /** A figure: a count, a time, a score. */
  figure: { ...heavy, fontSize: 22, lineHeight: 26, letterSpacing: -0.5, color: stan.ink, fontVariant: ['tabular-nums'] },
  /** A short line in the brand colour over a heading, sentence case ("Meet Stanley"). */
  eyebrow: { ...bold, fontSize: 14, lineHeight: 18, color: stan.accent },
  /** Button and chip labels. */
  label: { ...bold, fontSize: 16, lineHeight: 20, color: stan.ink },
  /** Small caps over a group of rows, and the bubble badges' label. */
  overline: { ...heavy, fontSize: 11, lineHeight: 14, letterSpacing: 0.8, textTransform: 'uppercase', color: stan.muted },
} as const;

/** The native bar's titles, in the brand face, white on the purple bar. */
export const barTitles = {
  headerLargeTitleStyle: { fontFamily: font.heavy, color: stan.onBrand },
  headerTitleStyle: { fontFamily: font.heavy, fontSize: 17, color: stan.onBrand },
} as const;
