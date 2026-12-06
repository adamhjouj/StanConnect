import { font, stan, type } from './theme';
import { Card } from 'heroui-native/card';
import { Spinner } from 'heroui-native/spinner';
import { Typography } from 'heroui-native/text';
import { Children, createContext, isValidElement, useContext, useEffect, useLayoutEffect, type ReactNode } from 'react';
import { AccessibilityInfo, Linking, Pressable, StyleSheet, Text, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
  type SharedValue } from 'react-native-reanimated';
import { errorMessage, RequestError, useRuntime } from '../circle/runtime';
import { brandTypeface } from './BrandLockup';
import { Copy, Disclosure, textChildren } from './Content';
import { useSubmit } from './Form';
import { useErrorToast } from './toast';
import { ArrowRight, ArrowUpRight, ChevronRight, glyph, GlyphProvider, type Glyph } from './glyphs';
import { settleIn } from './nativeMotion';
import { StanleyMood, type StanleyMoodName } from './StanleyMood';
import { StanArt, type ArtName } from './StanArt';
import { BubbleBadge, Chip as StanChip, PersonAvatar, Press, StanCard, type BubbleTone, type ButtonTone } from './StanKit';

/** iOS rounds its cards with a continuous curve; a class can't ask for one. HeroUI's Card already does. */
const smooth = { borderCurve: 'continuous' } as const;
/** A card's edge is a hairline, as a system group's is. A class can only ask for a whole point. */
// Grouped content is white on the grey page, as iOS draws it: no outline.
const edge = { borderWidth: 0, borderCurve: 'continuous' } as const;

export function Link({ to, children, replace = false, current, className }: {
  to: string; children: ReactNode; className?: string; replace?: boolean; current?: boolean;
}) {
  const { navigate } = useRuntime();
  const isPanel = className?.split(' ').includes('panel');
  return <Pressable accessibilityRole="link" accessibilityState={current === undefined ? undefined : { selected: current }}
    onPress={() => navigate(to, replace)} className={isPanel ? 'rounded-2xl active:opacity-75' : 'min-h-11 justify-center active:opacity-70'}>
    {isPanel ? <Card style={edge} className="min-h-11 flex-row items-center gap-3 rounded-3xl">
      {/* The disclosure chevron is as faint as the one in a system list, so it never competes with the row's text. */}
      <View className="min-w-0 flex-1 gap-2">{textChildren(children)}</View><ChevronRight size={glyph.inline} color={stan.faint} aria-hidden />
    </Card> : <View style={styles.wrapRow}>
      {/* An icon with no colour of its own would draw black, so it takes the link's. */}
      <GlyphProvider color={stan.accent}>
        {textChildren(children, (text, key) => <Typography key={key} className="text-accent" weight="medium">{text}</Typography>)}
      </GlyphProvider>
    </View>}
  </Pressable>;
}

/** The kit's tones on Stan's pills: primary is the mint call to action, secondary the brand tint. */
const tones = { primary: 'cta', secondary: 'soft', ghost: 'ghost', danger: 'danger' } as const satisfies Record<string, ButtonTone>;
const toneLook: Record<ButtonTone, { fill: string; ink: string }> = {
  cta: { fill: stan.cta, ink: stan.ctaInk }, brand: { fill: stan.accent, ink: stan.onBrand }, white: { fill: stan.surface, ink: stan.ink },
  onBrand: { fill: 'rgba(255, 255, 255, 0.16)', ink: stan.onBrand },
  soft: { fill: stan.tint, ink: stan.accentInk }, ghost: { fill: 'transparent', ink: stan.accent }, danger: { fill: stan.dangerTint, ink: stan.danger },
};

/**
 * Stan's pill button, for forms and pages. A trailing arrow among the children becomes the button's own, drawn in its
 * label colour, so a forward action reads as Stan's "Continue →".
 */
export function Button({ children, tone = 'primary', type, value, onClick, disabled, role, 'aria-label': label, 'aria-checked': checked }: {
  children: ReactNode; tone?: 'primary' | 'secondary' | 'ghost' | 'danger'; type?: 'button' | 'submit';
  value?: string; onClick?: () => void; disabled?: boolean; role?: 'radio'; 'aria-label'?: string; 'aria-checked'?: boolean;
}) {
  const submit = useSubmit();
  const look = toneLook[tones[tone]];
  const all = Children.toArray(children);
  const parts = all.filter(child => !(isValidElement(child) && child.type === ArrowRight));
  const arrow = parts.length < all.length;
  return <Press disabled={disabled} label={label} role={role ?? 'button'} selected={role === 'radio' ? checked : undefined}
    onPress={type === 'submit' ? () => submit?.(value ?? null) : onClick}
    style={[styles.button, { backgroundColor: look.fill }, tone === 'ghost' && styles.buttonGhost]}>
    <GlyphProvider color={look.ink}>
      {textChildren(parts, (text, key) => <Text key={key} style={[styles.buttonText, { color: look.ink }]}>{text}</Text>)}
      {arrow && <ArrowRight size={glyph.row} aria-hidden />}
    </GlyphProvider>
  </Press>;
}

export function LinkButton({ to, children, secondary = false }: { to: string; children: ReactNode; secondary?: boolean }) {
  const { navigate } = useRuntime();
  return <Button tone={secondary ? 'secondary' : 'primary'} onClick={() => navigate(to)}>{children}</Button>;
}

/** Inside a page pushed in a tab: hands the page's title to the system bar that sits over it. */
export const PushedPage = createContext<((title: string) => void) | null>(null);

/** `back` is for the web. On a phone the header's chevron and the edge swipe go back; a link here would push a second copy of the page. */
export function PageHeading({ eyebrow, title, description }: { eyebrow?: string; title: string; description?: string; back?: string }) {
  const nameBar = useContext(PushedPage);
  // A bar's title is a name, so it loses the full stop the web's headline carries.
  const name = title.replace(/\.$/, '');
  useLayoutEffect(() => { nameBar?.(name); }, [name, nameBar]);
  if (nameBar) return description ? <Typography color="muted">{description}</Typography> : null;
  return <View className="min-w-0 shrink gap-2">
    {eyebrow && <Typography type="body-sm" weight="semibold" className="text-accent">{eyebrow}</Typography>}
    <Typography.Heading type="h2" accessibilityRole="header" style={{ ...brandTypeface, letterSpacing: -0.9 }}>{title}</Typography.Heading>
    {description && <Typography color="muted">{description}</Typography>}
  </View>;
}

export function Panel({ title, description, children, id }: {
  title?: string; description?: ReactNode; children?: ReactNode; id?: string; className?: string;
}) {
  const content = textChildren(children);
  const heading = (title || description) && <View style={styles.panelHeading}>
    {title && <Text accessibilityRole="header" style={styles.panelTitle}>{title}</Text>}
    {description && <Typography type="body-sm" color="muted">{description}</Typography>}
  </View>;
  // A section: its title and note sit on the page, and only its content is grouped. The spacing is a style: as a
  // `gap-2.5` class it didn't apply, and the note ran into the card.
  return <View nativeID={id} style={styles.panelSection}>
    {heading}
    {content.length > 0 && <StanCard style={styles.panel}>{content}</StanCard>}
  </View>;
}

export function Empty({ title, description, icon: Icon, art, tone = 'brand', mood = 'sleeping', children }: {
  title: string; description?: string; icon?: Glyph; children?: ReactNode;
  /** Stan CONNECT's glossy art in a bubble badge, in place of Stanley: for a panel inside a screen, such as a sheet's tab. */
  art?: ArtName; tone?: BubbleTone;
  /** Stanley asleep while there's nothing yet; idle when something went wrong and he's waiting on you. */
  mood?: StanleyMoodName;
}) {
  // Nothing here yet: centred on the page with no box, so it reads as the state of the screen and not as one more card.
  // Stanley holds the space, with the screen's own glyph in a Stan bubble badge beside him.
  return <View className="items-center gap-4 px-8 py-10">
    {art ? <BubbleBadge size={88} tone={tone} tilt={-6}><StanArt name={art} size={50} /></BubbleBadge> : <View>
      <StanleyMood mood={mood} size={92} />
      {Icon && <View style={styles.emptyBadge}><BubbleBadge icon={Icon} size={44} tilt={8} /></View>}
    </View>}
    <View style={styles.emptyText}>
      <Text accessibilityRole="header" lineBreakStrategyIOS="push-out" style={styles.emptyTitle}>{title}</Text>
      {description && <Text lineBreakStrategyIOS="push-out" style={styles.emptyBody}>{description}</Text>}
    </View>
    {children}
  </View>;
}

const Pulse = createContext<SharedValue<number> | null>(null);

/**
 * Holds the place of what is loading, in that content's own shape, so the page doesn't jump when it lands. Build it from
 * the screen's own styles with a `Bone` for each line, face and picture. The bones pulse together; a spinner would blink
 * between every state. VoiceOver hears one "Loading", and Reduce Motion stills it.
 */
export function Pending({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const still = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (still) return;
    pulse.value = withRepeat(withTiming(0.45, { duration: 800, easing: Easing.inOut(Easing.ease) }), -1, true);
    return () => cancelAnimation(pulse);
  }, [pulse, still]);
  return <Pulse value={pulse}>
    <View style={style} accessible accessibilityRole="progressbar" accessibilityLabel="Loading" accessibilityState={{ busy: true }}>{children}</View>
  </Pulse>;
}

/**
 * One bone of a `Pending` skeleton. `size` is a circle, for a face. `line` is the line height of the text it stands for:
 * the bone sits in the middle of that line's box, so the skeleton is exactly as tall as the text will be. `onBrand` is
 * for the purple band.
 */
export function Bone({ width, height = 14, size, radius, line, onBrand = false, style }: {
  width?: DimensionValue; height?: number | 'auto'; size?: number; radius?: number; line?: number; onBrand?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const pulse = useContext(Pulse);
  const beat = useAnimatedStyle(() => ({ opacity: pulse ? pulse.value : 1 }));
  return <Animated.View style={[styles.bone, onBrand && styles.boneOnBrand,
    { width: size ?? width, height: size ?? height, borderRadius: radius ?? (size ? size / 2 : 6) },
    line && typeof height === 'number' ? { marginVertical: (line - height) / 2 } : null, style, beat]} />;
}

/** A page of panels that is loading: its opening line, then each section's title over a card, as `Panel` lays them out. */
export function PanelsPending({ panels = 2, lead = true, bare = false, face = false }: {
  panels?: number; lead?: boolean;
  /** The first panel has no title. */
  bare?: boolean;
  /** The first panel opens with someone's face. */
  face?: boolean;
}) {
  return <Pending style={styles.pendingPage}>
    {lead && <View><Bone width="92%" height={12} line={24} /><Bone width="58%" height={12} line={24} /></View>}
    {Array.from({ length: panels }, (_, index) => <View key={index} style={styles.panelSection}>
      {!(bare && index === 0) && <View style={styles.panelHeading}><Bone width={[168, 132, 190][index % 3]} height={16} line={25} /></View>}
      <StanCard style={styles.panel}>
        {face && index === 0 && <Bone size={64} />}
        <View><Bone width="88%" height={12} line={24} /><Bone width="64%" height={12} line={24} /></View>
        <Bone width={156} height={48} radius={24} />
      </StanCard>
    </View>)}
  </Pending>;
}

/** Between screens, when what comes next isn't this page's data: signing in, connecting, being sent on. No shape to hold, so no bones. */
export function Waiting({ inline = false }: { /** Under a title that already says what is happening. */ inline?: boolean }) {
  return <View style={inline ? styles.waitingInline : styles.waiting} accessible accessibilityRole="progressbar" accessibilityLabel="Loading" accessibilityState={{ busy: true }}>
    <Spinner />
  </View>;
}

export function ReadError({ error, retry, publicMissing = false }: { error: unknown; retry?: () => void; publicMissing?: boolean }) {
  if (publicMissing && error instanceof RequestError && [403, 404].includes(error.status ?? 0)) return <NotFound />;
  return <Empty title="This page couldn’t load" description={errorMessage(error)} mood="idle">
    {retry && <Button onClick={retry}>Try again</Button>}
  </Empty>;
}

export function NotFound() {
  return <Empty title="We couldn’t find that page" description="The page may have moved or access may have changed." mood="idle">
    <LinkButton to="/">Go to Stan CONNECT</LinkButton>
  </Empty>;
}

export function Feedback({ busy, error, success }: { busy?: boolean; error?: string; success?: string }) {
  useErrorToast(error);
  // iOS has no live regions, so VoiceOver is told when something succeeds.
  useEffect(() => { if (success) AccessibilityInfo.announceForAccessibility(success); }, [success]);
  return <>
    {busy && <View className="flex-row items-center gap-2"><Spinner size="sm" /><Copy role="status">Working…</Copy></View>}
    {success && <Animated.View entering={settleIn} style={[smooth, { backgroundColor: stan.successTint, paddingVertical: 10 }]} className="rounded-xl px-3">
      <Copy role="status" className="success">{success}</Copy>
    </Animated.View>}
  </>;
}

export function Chip({ children }: { children: ReactNode }) {
  return <StanChip label={Children.toArray(children).join('')} tone="tint" small />;
}

export function Tags({ values }: { values: readonly string[] }) {
  return <View style={styles.wrap}>
    {values.filter(Boolean).map(tag => <Chip key={tag}>{tag.replaceAll('_', ' ')}</Chip>)}
  </View>;
}

/** Someone with no photo: their initials on their own Stan tint, the same on every screen (see `PersonAvatar`). */
export function Avatar({ name, large = false, size = large ? 64 : 48 }: { name: string; large?: boolean; size?: number }) {
  return <PersonAvatar name={name} size={size} />;
}

export function SourceLink({ url, children }: { url: unknown; children?: ReactNode; className?: string }) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null;
  let host: string;
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { return null; }
  return <Press role="link" onPress={() => void Linking.openURL(url).catch(() => {})} style={styles.source}>
    <Text style={styles.sourceText}>{children ?? host}</Text><ArrowUpRight size={glyph.inline} color={stan.accent} aria-hidden />
  </Press>;
}

export function EvidenceChips({ evidence, sources = [] }: {
  evidence: readonly { evidenceId: string; quote: string }[];
  sources?: readonly { id: string; kind: string; sourceUrl: string | null }[];
}) {
  return <View className="gap-2">{evidence.map(({ evidenceId, quote }, index) => {
    const source = sources.find(item => item.id === evidenceId);
    const label = source?.kind === 'caption' ? 'Supplied caption' : source?.kind === 'transcript' ? 'Transcript excerpt' :
      evidenceId.startsWith('excerpt:') ? 'Supplied excerpt' : 'Profile evidence';
    return <Disclosure key={`${evidenceId}:${index}`} title={`${label}${evidence.length > 1 ? ` ${index + 1}` : ''}`}>
      <Copy as="blockquote">{quote}</Copy><SourceLink url={source?.sourceUrl}>Creator’s source reference</SourceLink>
    </Disclosure>;
  })}</View>;
}

const styles = StyleSheet.create({
  panelTitle: { ...type.section },
  panel: { gap: 12 },
  button: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 22,
    borderRadius: 999, borderCurve: 'continuous' },
  buttonGhost: { paddingHorizontal: 8 },
  buttonText: { fontFamily: font.bold, fontSize: 16, lineHeight: 20, textAlign: 'center', flexShrink: 1, fontVariant: ['tabular-nums'] },
  // Spacing in styles, not half-step classes (`gap-1.5`, `h-3.5`): those did not apply in the native build.
  panelSection: { gap: 12, paddingTop: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  emptyText: { alignItems: 'center', gap: 6 },
  panelHeading: { gap: 4, paddingHorizontal: 4 },
  emptyBadge: { position: 'absolute', right: -14, bottom: 0 },
  emptyTitle: { ...type.section, textAlign: 'center' },
  emptyBody: { fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: stan.muted, textAlign: 'center', maxWidth: 300 },
  source: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  sourceText: { fontFamily: font.semibold, fontSize: 15, color: stan.accent },
  // The hairline colour: it shows on white cards and on the grey page alike.
  bone: { backgroundColor: stan.line, borderCurve: 'continuous' },
  boneOnBrand: { backgroundColor: 'rgba(255, 255, 255, 0.24)' },
  // A page's parts sit 18 apart, as the shell sets them.
  pendingPage: { gap: 18 },
  // Fills a full screen and sits in its middle; on a scrolling page it keeps some room of its own.
  waiting: { flexGrow: 1, minHeight: 160, alignItems: 'center', justifyContent: 'center' },
  waitingInline: { paddingVertical: 12, alignItems: 'center' },
});
