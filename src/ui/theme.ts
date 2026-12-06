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
  page: '#f7f7f8',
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
