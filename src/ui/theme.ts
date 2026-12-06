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
