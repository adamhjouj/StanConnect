import { useEffect, useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type AccessibilityRole, type GestureResponderEvent, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path, Polygon } from 'react-native-svg';
import { ArrowRight, glyph, GlyphProvider, X, type Glyph } from './glyphs';
import { pop, pressEase } from './nativeMotion';
import { LinearGradient } from 'expo-linear-gradient';
import { useAvatar } from './avatar';
import { barTitles, brand, faceTone, font, palette, radius, shadow, stan, type } from './theme';

/**
 * Stan CONNECT's shared parts, built from Stan's own (docs/ui-revamp/STAN_SYSTEM.md). Every screen uses these for its
 * buttons, cards, avatars, rows, chips, badges, sheet headers and its top surface, so the same thing looks and answers
 * the same everywhere. Native only.
 */

// ——— The top surface ———

/**
 * The bar every stack draws: Stan's purple, as their mobile site's top bar is, with white titles and a light status bar.
 * It carries straight on into the `BrandBand` at the top of the page under it, so bar, status bar and page are one
 * surface at rest and while scrolling.
 */
export const brandBar = {
  headerTransparent: false,
  headerStyle: { backgroundColor: brand[500] },
  headerLargeStyle: { backgroundColor: brand[500] },
  headerShadowVisible: false,
  headerLargeTitleShadowVisible: false,
  headerTintColor: stan.onBrand,
  headerBackButtonDisplayMode: 'minimal',
  statusBarStyle: 'light',
  ...barTitles,
} as const;

/**
 * The purple band a page opens with, under the bar. It reaches far up behind the list, so pulling the page down shows
 * more purple rather than a seam, and ends in Stan's slanted edge, as their home page's hero does.
 */
export function BrandBand({ children, style, edge = true }: { children?: ReactNode; style?: StyleProp<ViewStyle>; edge?: boolean }) {
  return <View style={[styles.band, style]}>
    <View pointerEvents="none" style={styles.bandReach} />
    {children}
    {edge && <Svg pointerEvents="none" width="100%" height={BAND_EDGE} viewBox="0 0 100 28" preserveAspectRatio="none" style={styles.bandEdge}>
      <Polygon points="0,28 100,0 100,28" fill={stan.page} />
    </Svg>}
  </View>;
}
/** The slanted edge's rise across the screen: 4°, as on stan.store. */
export const BAND_EDGE = 28;

// ——— Press ———

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * The one press response: anything tappable sinks to 97% on Stan's store curve as the finger lands, and springs back with
 * their overshoot, so it bounces a little. Reduce Motion dims instead.
 */
export function Press({ children, onPress, onLongPress, disabled, style, label, hint, role = 'button', selected, sink = 0.97, testID }: {
  children: ReactNode; onPress?: (event: GestureResponderEvent) => void; onLongPress?: () => void; disabled?: boolean;
  style?: StyleProp<ViewStyle>; label?: string; hint?: string; role?: AccessibilityRole; selected?: boolean; sink?: number; testID?: string;
}) {
  const down = useSharedValue(0);
  const still = useReducedMotion();
  const answer = useAnimatedStyle(() => still ? { opacity: 1 - down.value * 0.3 }
    : { transform: [{ scale: 1 - down.value * (1 - sink) }] });
  return <AnimatedPressable accessibilityRole={role} accessibilityLabel={label} accessibilityHint={hint} testID={testID}
    accessibilityState={{ disabled: !!disabled, ...(selected === undefined ? {} : { selected }) }} disabled={disabled}
    onPress={onPress} onLongPress={onLongPress} delayLongPress={350}
    onPressIn={() => { down.value = withTiming(1, { duration: 180, easing: pressEase }); }}
    onPressOut={() => { down.value = withTiming(0, { duration: 320, easing: pop }); }}
    style={[style, answer, disabled && styles.disabled]}>
    {children}
  </AnimatedPressable>;
}

// ——— Buttons ———

export type ButtonTone = 'cta' | 'brand' | 'white' | 'onBrand' | 'soft' | 'ghost' | 'danger';
const buttonTones: Record<ButtonTone, { fill: string; ink: string; shadow?: string }> = {
  /** The one primary action: Stan's mint pill with navy text and an arrow. */
  cta: { fill: stan.cta, ink: stan.ctaInk, shadow: shadow.soft },
  /** A strong second action on white: Stan's purple pill. */
  brand: { fill: brand[500], ink: stan.onBrand, shadow: shadow.brand },
  /** On the purple surface: white with navy, as "Sign Up" in Stan's top bar. */
  white: { fill: stan.surface, ink: stan.ink },
  /** A quiet action on the purple surface: white text on a veil of white. */
  onBrand: { fill: 'rgba(255, 255, 255, 0.16)', ink: stan.onBrand },
  /** A quiet action: the brand tint with deep brand text. */
  soft: { fill: stan.tint, ink: stan.accentInk },
  ghost: { fill: 'transparent', ink: stan.accent },
  danger: { fill: stan.dangerTint, ink: stan.danger },
};
const buttonSizes = { lg: { height: 56, text: 18, pad: 28 }, md: { height: 48, text: 16, pad: 22 }, sm: { height: 36, text: 14, pad: 14 } } as const;

/**
 * Stan's pill button. `arrow` adds their trailing arrow; the mint call to action carries one unless told not to. In a
 * column it keeps its own width (`wide` stretches it); `inline` centres it on a row instead of pinning it to the top.
 */
export function StanButton({ label, onPress, tone = 'cta', size = 'md', icon: Icon, arrow = tone === 'cta', disabled, busy, wide,
  inline, accessibilityLabel, testID }: {
  label: string; onPress?: () => void; tone?: ButtonTone; size?: keyof typeof buttonSizes; icon?: Glyph; arrow?: boolean;
  disabled?: boolean; busy?: boolean; wide?: boolean; inline?: boolean; accessibilityLabel?: string; testID?: string;
}) {
  const look = buttonTones[tone];
  const measure = buttonSizes[size];
  return <Press onPress={onPress} disabled={disabled || busy} label={accessibilityLabel ?? label} testID={testID}
    style={[styles.button, { minHeight: measure.height, paddingHorizontal: measure.pad, backgroundColor: look.fill,
      boxShadow: look.shadow }, wide && styles.wide, inline && styles.inline, tone === 'ghost' && styles.ghost]}>
    <GlyphProvider color={look.ink}>
      {Icon && <Icon size={size === 'sm' ? glyph.inline : glyph.row} weight="bold" aria-hidden />}
      <Text numberOfLines={1} style={[styles.buttonText, { fontSize: measure.text, color: look.ink },
        size === 'lg' && styles.buttonTextHeavy]}>{busy ? 'Working…' : label}</Text>
      {arrow && <ArrowRight size={size === 'sm' ? glyph.inline : glyph.row} weight="bold" aria-hidden />}
    </GlyphProvider>
  </Press>;
}

/** A round button for one glyph: a sheet's close, a toolbar action. White on colour, tinted on white. */
/**
 * A round icon button. `soft` sits on white, `veil` is a quiet one on purple, and `white` is Stan's white circle on
 * purple, for a bar's main controls. Children (a badge, a dot) sit over its corner.
 */
export function RoundButton({ icon: Icon, label, onPress, tone = 'soft', size = 36, children }: {
  icon: Glyph; label: string; onPress: () => void; tone?: 'soft' | 'veil' | 'white'; size?: number; children?: ReactNode;
}) {
  return <View>
    <Press onPress={onPress} label={label} sink={0.9}
      style={[styles.round, { width: size, height: size, borderRadius: size / 2 }, roundTones[tone]]}>
      <Icon size={Math.round(size * 0.48)} color={tone === 'veil' ? stan.onBrand : stan.ink} weight="bold" aria-hidden />
    </Press>
    {children}
  </View>;
}

/**
 * A headline with one emphasised word, as Stan's hero writes "the *easiest* way": wrap the word in asterisks and it is set
 * in the 800 italic. Use it once a screen at most.
 */
export function emphasise(text: string): ReactNode {
  return text.split(/(\*[^*]+\*)/).map((part, index) => part.startsWith('*') && part.endsWith('*') && part.length > 2
    ? <Text key={index} style={styles.emphasis}>{part.slice(1, -1)}</Text> : part);
}

// ——— Cards ———

export type CardTone = 'white' | 'cream' | 'tint' | 'brand' | 'navy' | 'mint' | 'gold';
const cardTones: Record<CardTone, string> = {
  white: stan.surface, cream: stan.cream, tint: stan.tint, brand: brand[500], navy: stan.ink, mint: palette.mintLight,
  gold: palette.goldLight,
};

/**
 * Stan's card: radius 20 with their long violet shadow. `onBrand` deepens the shadow so it lifts off purple; `tilt`
 * turns it a few degrees, as the cards in Stan's hero sit.
 */
export function StanCard({ children, tone = 'white', tilt, onBrand = false, flat = false, style, onPress, onLongPress, label, hint }: {
  children: ReactNode; tone?: CardTone; tilt?: number; onBrand?: boolean; flat?: boolean; style?: StyleProp<ViewStyle>;
  onPress?: (event: GestureResponderEvent) => void; onLongPress?: () => void; label?: string; hint?: string;
}) {
  const look = [styles.card, { backgroundColor: cardTones[tone], boxShadow: flat ? undefined : onBrand ? shadow.onBrand : shadow.card },
    tilt ? { transform: [{ rotate: `${tilt}deg` }] } : null, style];
  if (!onPress) return <View style={look}>{children}</View>;
  return <Press onPress={onPress} onLongPress={onLongPress} label={label} hint={hint} sink={0.98} style={look}>{children}</Press>;
}

// ——— People ———

/** Up to two initials from a name or a handle: "Marques Brownlee" is MB, "@ali.abdaal" is AA. */
export function initialsOf(name: string) {
  return name.trim().replace(/^@/, '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(word => word[0]?.toUpperCase()).join('');
}

/** Someone's initials on a glossy bubble in their own Stan colour: the face of anyone whose photo can't be shown. */
export function InitialsFace({ name, size }: { name: string; size: number }) {
  const tone = faceTone(name);
  return <LinearGradient colors={[tone.from, tone.to]} start={{ x: 0.15, y: 0 }} end={{ x: 0.85, y: 1 }}
    style={[styles.initialsTile, { width: size, height: size, borderRadius: size / 2 }]}>
    <Text allowFontScaling={false} style={[styles.initials, { color: tone.ink, fontSize: Math.round(size * 0.38),
      letterSpacing: size > 40 ? -0.4 : 0 }]}>{initialsOf(name) || '·'}</Text>
  </LinearGradient>;
}

/**
 * Everyone's face, the same way everywhere: their photo, or their initials on a glossy Stan-colour bubble. The photo
 * draws over the initials once it loads, so a face is never blank while it loads or when it can't. Give a creator's
 * Instagram `handle` and an expired photo link falls back to the API's copy, which lasts (see `useAvatar`). Never guess
 * a handle from a name: a member called Leon is not @leon. `ring` draws a coloured ring with a white gap, for medals and
 * someone who is new.
 */
export function PersonAvatar({ name, uri, handle, size = 44, ring, ringWidth = 2 }: {
  name: string; uri?: string | null; handle?: string | null; size?: number; ring?: string; ringWidth?: number;
}) {
  const photo = useAvatar(uri, handle);
  const inner = ring ? size - (ringWidth + 2) * 2 : size;
  const face = <View style={{ width: inner, height: inner, borderRadius: inner / 2, overflow: 'hidden' }}>
    <InitialsFace name={name} size={inner} />
    {photo.uri && <Image key={photo.uri} source={{ uri: photo.uri }} onLoad={photo.onLoad} onError={photo.onError}
      accessibilityIgnoresInvertColors style={StyleSheet.absoluteFill} />}
  </View>;
  if (!ring) return <View aria-hidden>{face}</View>;
  return <View aria-hidden style={[styles.ring, { width: size, height: size, borderRadius: size / 2, borderColor: ring,
    borderWidth: ringWidth }]}>{face}</View>;
}

/** Faces that overlap, as Stan Community stacks members: up to `max`, each ringed in the surface colour. */
export function FacePile({ people, size = 28, max = 3, surface = stan.surface }: {
  people: readonly { name: string; uri?: string | null; handle?: string | null }[]; size?: number; max?: number; surface?: string;
}) {
  return <View style={styles.pile} aria-hidden>
    {people.slice(0, max).map((person, index) => <View key={`${person.name}:${index}`}
      style={[styles.pileFace, { marginLeft: index ? -size * 0.32 : 0, borderColor: surface, borderRadius: size / 2 + 2, zIndex: max - index }]}>
      <PersonAvatar name={person.name} uri={person.uri} handle={person.handle} size={size} />
    </View>)}
  </View>;
}

// ——— Rows and sections ———

/**
 * The one list row: something on the left (a face or a badge), a name and a line under it, and something on the right.
 * 64 points tall at least, text starting 16 past the leading item.
 */
export function Row({ leading, title, subtitle, meta, trailing, onPress, onLongPress, label, hint, tone }: {
  leading?: ReactNode; title: ReactNode; subtitle?: ReactNode; meta?: string; trailing?: ReactNode;
  onPress?: (event: GestureResponderEvent) => void;
  onLongPress?: () => void; label?: string; hint?: string; tone?: string;
}) {
  const body = <>
    {leading}
    <View style={styles.rowText}>
      <View style={styles.rowTop}>
        <Text numberOfLines={1} style={[type.name, styles.rowTitle]}>{title}</Text>
        {!!meta && <Text style={styles.rowMeta}>{meta}</Text>}
      </View>
      {!!subtitle && <Text numberOfLines={2} lineBreakStrategyIOS="push-out" style={styles.rowSubtitle}>{subtitle}</Text>}
    </View>
    {trailing}
  </>;
  const look = [styles.row, tone ? { backgroundColor: tone } : null];
  return onPress ? <Press onPress={onPress} onLongPress={onLongPress} label={label} hint={hint} sink={0.98} style={look}>{body}</Press>
    : <View style={look}>{body}</View>;
}

/** A section's heading on the page: Stan's heavy face, with an optional eyebrow over it and an action at the end. */
export function SectionHeader({ title, eyebrow, action, onBrand = false }: {
  title: string; eyebrow?: string; action?: ReactNode; onBrand?: boolean;
}) {
  return <View style={styles.section}>
    <View style={styles.sectionText}>
      {!!eyebrow && <Text style={[type.eyebrow, onBrand && { color: stan.onBrandSoft }]}>{eyebrow}</Text>}
      <Text accessibilityRole="header" style={[type.section, onBrand && { color: stan.onBrand }]}>{title}</Text>
    </View>
    {action}
  </View>;
}

/** One sheet header for every sheet: an optional eyebrow, the title in Stan's face, and the round close button. */
export function SheetHeader({ title, eyebrow, onClose, closeLabel = 'Close' }: {
  title?: string; eyebrow?: string; onClose: () => void; closeLabel?: string;
}) {
  return <View style={styles.sheetHead}>
    <View style={styles.sectionText}>
      {!!eyebrow && <Text style={type.eyebrow}>{eyebrow}</Text>}
      {!!title && <Text accessibilityRole="header" numberOfLines={2} style={type.title}>{title}</Text>}
    </View>
    <RoundButton icon={X} label={closeLabel} onPress={onClose} size={32} />
  </View>;
}

// ——— Chips and badges ———

export type ChipTone = 'white' | 'brand' | 'tint' | 'mint' | 'gold' | 'coral' | 'sky' | 'onBrand';
const chipTones: Record<ChipTone, { fill: string; ink: string }> = {
  white: { fill: stan.surface, ink: stan.ink },
  brand: { fill: brand[500], ink: stan.onBrand },
  tint: { fill: stan.tint, ink: stan.accentInk },
  mint: { fill: palette.mintLight, ink: palette.mintDark },
  gold: { fill: palette.gold, ink: palette.navy },
  coral: { fill: palette.coralLight, ink: stan.danger },
  sky: { fill: palette.skyLight, ink: palette.primaryDark },
  onBrand: { fill: 'rgba(255, 255, 255, 0.16)', ink: stan.onBrand },
};

/** Stan's pill tag: PJS 700, an emoji or glyph first, as "💰 · Business Coach". */
export function Chip({ label, emoji, icon: Icon, tone = 'tint', small = false }: {
  label: string; emoji?: string; icon?: Glyph; tone?: ChipTone; small?: boolean;
}) {
  const look = chipTones[tone];
  return <View style={[styles.chip, small && styles.chipSmall, { backgroundColor: look.fill }]}>
    {!!emoji && <Text style={[styles.chipEmoji, small && styles.chipEmojiSmall]}>{emoji}</Text>}
    {Icon && <Icon size={small ? 12 : 14} color={look.ink} weight="fill" aria-hidden />}
    <Text numberOfLines={1} style={[styles.chipText, small && styles.chipTextSmall, { color: look.ink }]}>{label}</Text>
  </View>;
}

export type BubbleTone = 'brand' | 'mint' | 'gold' | 'sky' | 'coral';
const bubbleTones: Record<BubbleTone, { fill: string; ring: string; glyph: string; tone: string }> = {
  brand: { fill: brand[400], ring: brand[300], glyph: stan.onBrand, tone: stan.cta },
  mint: { fill: palette.mint, ring: palette.mintSoft, glyph: palette.mintDark, tone: stan.surface },
  gold: { fill: palette.gold, ring: palette.goldSoft, glyph: palette.navy, tone: stan.surface },
  sky: { fill: palette.sky, ring: palette.skyLight, glyph: stan.onBrand, tone: palette.gold },
  coral: { fill: palette.coral, ring: palette.flameSoft, glyph: stan.onBrand, tone: palette.gold },
};

/**
 * Stan's bubble badge: a circle with a thin lighter ring, a glyph in it, and a small uppercase label, as CALENDAR,
 * COURSES and DOWNLOADS sit around their hero. `children` replaces the glyph with one of the drawn Stan icons.
 */
export function BubbleBadge({ icon: Icon, label, size = 72, tone = 'brand', tilt, children }: {
  icon?: Glyph; label?: string; size?: number; tone?: BubbleTone; tilt?: number; children?: ReactNode;
}) {
  const look = bubbleTones[tone];
  const ring = Math.max(2, Math.round(size / 22));
  return <View aria-hidden style={[styles.bubble, { width: size, height: size, borderRadius: size / 2, backgroundColor: look.fill,
    borderColor: look.ring, borderWidth: ring }, tilt ? { transform: [{ rotate: `${tilt}deg` }] } : null]}>
    {children ?? (Icon && <Icon size={Math.round(size * (label ? 0.4 : 0.48))} color={look.glyph} weight="duotone" tone={look.tone} aria-hidden />)}
    {!!label && size >= 56 && <Text allowFontScaling={false} numberOfLines={1}
      style={[styles.bubbleLabel, { fontSize: Math.max(8, Math.round(size * 0.12)), color: look.glyph }]}>{label}</Text>}
  </View>;
}

/** A number in a coin: a rank, a count. Stan's yellow with navy, or any tone. */
export function Coin({ children, size = 28, fill = palette.gold, ink = palette.navy }: {
  children: ReactNode; size?: number; fill?: string; ink?: string;
}) {
  return <View style={[styles.coin, { width: size, height: size, borderRadius: size / 2, backgroundColor: fill }]}>
    <Text allowFontScaling={false} style={[styles.coinText, { fontSize: Math.round(size * 0.46), color: ink }]}>{children}</Text>
  </View>;
}

// ——— Stan's marks ———

/** The rounded block behind a key word, as getstanley.ai sets "Stanley." */
export function Highlight({ children, color = stan.highlight, style }: { children: ReactNode; color?: string; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.highlight, { backgroundColor: color }, style]}>{children}</View>;
}

/**
 * Stan's hand-drawn yellow mark: a ring around a number ("0%") or a swoosh under a word ("anyone"). Drawn once; it
 * sits behind or under what it marks.
 */
export function Scribble({ kind, width, height, color = palette.gold, style }: {
  kind: 'ring' | 'underline'; width: number; height: number; color?: string; style?: StyleProp<ViewStyle>;
}) {
  return <Svg pointerEvents="none" width={width} height={height} viewBox={kind === 'ring' ? '0 0 120 80' : '0 0 120 16'}
    preserveAspectRatio="none" style={style}>
    {kind === 'ring'
      ? <Path d="M70 6 C 34 2, 6 18, 8 42 C 10 66, 46 76, 78 72 C 108 68, 118 48, 112 30 C 106 12, 80 4, 52 8"
        stroke={color} strokeWidth={5} strokeLinecap="round" fill="none" />
      : <Path d="M4 11 C 30 4, 70 3, 116 7" stroke={color} strokeWidth={5} strokeLinecap="round" fill="none" />}
  </Svg>;
}

/** A small label over a big navy figure, as in Stan's app ("Total Revenue / CA$4,237.00"). */
export function Stat({ value, label, onBrand = false }: { value: ReactNode; label: string; onBrand?: boolean }) {
  return <View style={styles.stat}>
    <Text style={[type.figure, onBrand && { color: stan.onBrand }]}>{value}</Text>
    <Text style={[styles.statLabel, onBrand && { color: stan.onBrandSoft }]}>{label}</Text>
  </View>;
}

// What has already counted or grown this session: the frequency rule. A figure on a screen people come back to counts
// the first time it is seen, not on every visit.
const seen = new Set<string>();

/**
 * Whether this is the first time `id` is seen this session, marking it seen. No `id` means every mount is a first sight,
 * for a moment that is itself rare (a profile card opening). Reduce Motion counts everything as seen.
 */
export function useFirstSight(id?: string) {
  const still = useReducedMotion();
  const [first] = useState(() => !still && (id === undefined || !seen.has(id)));
  useEffect(() => { if (id !== undefined) seen.add(id); }, [id]);
  return first;
}

/**
 * A number that counts up to itself when it arrives, as Stan's revenue figures roll in: 0.7s on a strong ease-out,
 * after `delay`. With an `id` it counts only the first time that figure is seen this session; later it, and any change
 * to it, just shows. Reduce Motion shows it at once; VoiceOver always reads the final value.
 */
export function CountUp({ id, value, delay = 0, duration = 700, format = String, style }: {
  id?: string; value: number; delay?: number; duration?: number; format?: (value: number) => string; style?: StyleProp<TextStyle>;
}) {
  const first = useFirstSight(id);
  const [progress, setProgress] = useState(first ? 0 : 1);
  useEffect(() => {
    if (!first) return;
    let frame = 0;
    const start = Date.now() + delay;
    const tick = () => {
      const t = Math.min(1, Math.max(0, (Date.now() - start) / duration));
      setProgress(t);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [delay, duration, first]);
  return <Text accessibilityLabel={format(value)} style={style}>{format(Math.round(value * (1 - (1 - progress) ** 3)))}</Text>;
}

const styles = StyleSheet.create({
  band: { backgroundColor: brand[500], paddingBottom: BAND_EDGE },
  bandReach: { position: 'absolute', top: -1000, left: -1000, right: -1000, height: 1000, backgroundColor: brand[500] },
  bandEdge: { position: 'absolute', left: 0, right: 0, bottom: -1 },
  disabled: { opacity: 0.45 },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radius.pill,
    borderCurve: 'continuous', alignSelf: 'flex-start' },
  wide: { alignSelf: 'stretch' },
  inline: { alignSelf: 'center' },
  ghost: { paddingHorizontal: 6 },
  buttonText: { fontFamily: font.bold, flexShrink: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
  buttonTextHeavy: { fontFamily: font.heavy, letterSpacing: -0.2 },
  round: { alignItems: 'center', justifyContent: 'center' },
  emphasis: { fontFamily: font.heavyItalic, fontWeight: 'normal' },
  roundVeil: { backgroundColor: 'rgba(255, 255, 255, 0.18)' },
  roundSoft: { backgroundColor: stan.soft },
  roundWhite: { backgroundColor: stan.surface, boxShadow: shadow.onBrand },
  card: { borderRadius: radius.card, borderCurve: 'continuous', padding: 16 },
  initialsTile: { alignItems: 'center', justifyContent: 'center' },
  initials: { fontFamily: font.heavy },
  ring: { alignItems: 'center', justifyContent: 'center', backgroundColor: stan.surface },
  pile: { flexDirection: 'row' },
  pileFace: { borderWidth: 2, backgroundColor: stan.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 8 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  rowTitle: { flexShrink: 1 },
  rowMeta: { marginLeft: 'auto', fontFamily: font.regular, fontSize: 13, color: stan.muted, fontVariant: ['tabular-nums'] },
  rowSubtitle: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: stan.muted },
  section: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  sectionText: { flex: 1, minWidth: 0, gap: 2 },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: 12, borderRadius: radius.pill,
    alignSelf: 'flex-start' },
  chipSmall: { minHeight: 24, paddingHorizontal: 9, gap: 4 },
  chipEmoji: { fontFamily: font.regular, fontSize: 14 },
  chipEmojiSmall: { fontSize: 11 },
  chipText: { fontFamily: font.bold, fontSize: 13, flexShrink: 1 },
  chipTextSmall: { fontSize: 11.5 },
  bubble: { alignItems: 'center', justifyContent: 'center', gap: 2, boxShadow: shadow.onBrand },
  bubbleLabel: { fontFamily: font.heavy, letterSpacing: 0.6, textTransform: 'uppercase' },
  coin: { alignItems: 'center', justifyContent: 'center' },
  coinText: { fontFamily: font.heavy, fontVariant: ['tabular-nums'] },
  highlight: { borderRadius: 10, borderCurve: 'continuous', paddingHorizontal: 6, alignSelf: 'flex-start' },
  stat: { gap: 2 },
  statLabel: { fontFamily: font.regular, fontSize: 13, lineHeight: 17, color: stan.muted },
});

const roundTones = { soft: styles.roundSoft, veil: styles.roundVeil, white: styles.roundWhite };
