import { lift, personTone, stan } from './theme';
import { Button as HeroButton } from 'heroui-native/button';
import { Card } from 'heroui-native/card';
import { Chip as HeroChip } from 'heroui-native/chip';
import { useThemeColor } from 'heroui-native/hooks';
import { Skeleton } from 'heroui-native/skeleton';
import { Spinner } from 'heroui-native/spinner';
import { Typography } from 'heroui-native/text';
import { createContext, useContext, useEffect, useLayoutEffect, type ReactNode } from 'react';
import { AccessibilityInfo, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { errorMessage, RequestError, useRuntime } from '../circle/runtime';
import { brandTypeface } from './BrandLockup';
import { Copy, Disclosure, textChildren } from './Content.native';
import { useSubmit } from './Form.native';
import { useErrorToast } from './toast.native';
import { ArrowUpRight, ChevronRight, LucideProvider, type LucideIcon } from './icons';
import { buttonFeedback, settleIn } from './nativeMotion';
import { StanleyMood, type StanleyMoodName } from './StanleyMood';

/** iOS rounds its cards with a continuous curve; a class can't ask for one. HeroUI's Card already does. */
const smooth = { borderCurve: 'continuous' } as const;
/** A card's edge is a hairline, as a system group's is. A class can only ask for a whole point. */
// Grouped content is white on the grey page, as iOS draws it: no outline.
const edge = { borderWidth: 0, borderCurve: 'continuous' } as const;
/** A label that counts down keeps its width. */
const figures = { fontVariant: ['tabular-nums'] } as const;

export function Link({ to, children, replace = false, current, className }: {
  to: string; children: ReactNode; className?: string; replace?: boolean; current?: boolean;
}) {
  const { navigate } = useRuntime();
  const isPanel = className?.split(' ').includes('panel');
  return <Pressable accessibilityRole="link" accessibilityState={current === undefined ? undefined : { selected: current }}
    onPress={() => navigate(to, replace)} className={isPanel ? 'rounded-2xl active:opacity-75' : 'min-h-11 justify-center active:opacity-70'}>
    {isPanel ? <Card style={edge} className="min-h-11 flex-row items-center gap-3 rounded-3xl">
      {/* The disclosure chevron is as faint as the one in a system list, so it never competes with the row's text. */}
      <View className="min-w-0 flex-1 gap-2">{textChildren(children)}</View><ChevronRight size={16} color="#c4c2cc" strokeWidth={2.5} aria-hidden />
    </Card> : <View className="flex-row flex-wrap items-center gap-1.5">
      {/* An icon with no colour of its own would draw black, so it takes the link's. */}
      <LucideProvider color={stan.accent}>
        {textChildren(children, (text, key) => <Typography key={key} className="text-accent" weight="medium">{text}</Typography>)}
      </LucideProvider>
    </View>}
  </Pressable>;
}

/** The colour HeroUI gives each tone's label, so an icon beside it matches instead of drawing black. */
const labelColor = { primary: 'accent-foreground', secondary: 'accent-soft-foreground', ghost: 'default-foreground', danger: 'danger-foreground' } as const;

export function Button({ children, tone = 'primary', type, value, onClick, disabled, role, 'aria-label': label, 'aria-checked': checked }: {
  children: ReactNode; tone?: 'primary' | 'secondary' | 'ghost' | 'danger'; type?: 'button' | 'submit';
  value?: string; onClick?: () => void; disabled?: boolean; role?: 'radio'; 'aria-label'?: string; 'aria-checked'?: boolean;
}) {
  const submit = useSubmit();
  const iconColor = useThemeColor(labelColor[tone]);
  // Secondary sits on the indigo wash, so it never reads as one of the grey fields beside it.
  return <HeroButton variant={tone} isDisabled={disabled} animation={buttonFeedback}
    className={tone === 'secondary' ? 'h-auto bg-accent-soft py-2' : 'h-auto py-2'} style={{ minHeight: 48 }}
    accessibilityLabel={label} role={role} aria-checked={checked} onPress={type === 'submit' ? () => submit?.(value ?? null) : onClick}>
    <LucideProvider color={iconColor}>
      {textChildren(children, (text, key) => <HeroButton.Label key={key} className="shrink text-center" style={figures}>{text}</HeroButton.Label>)}
    </LucideProvider>
  </HeroButton>;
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
  const heading = (title || description) && <View className="gap-1 px-1">
    {title && <Text accessibilityRole="header" style={styles.panelTitle}>{title}</Text>}
    {description && <Typography type="body-sm" color="muted">{description}</Typography>}
  </View>;
  // A section: its title and note sit on the page, and only its content is grouped.
  return <View nativeID={id} className="gap-2.5 pt-2">
    {heading}
    {content.length > 0 && <Card style={edge} className="gap-3 rounded-3xl">{content}</Card>}
  </View>;
}

export function Empty({ title, description, icon: Icon, mood = 'sleeping', children }: {
  title: string; description?: string; icon?: LucideIcon; children?: ReactNode;
  /** Stanley asleep while there's nothing yet; idle when something went wrong and he's waiting on you. */
  mood?: StanleyMoodName;
}) {
  // Nothing here yet: centred on the page with no box, so it reads as the state of the screen and not as one more card.
  // Stanley holds the space, with the screen's own icon pinned to him so the state still says what it's about.
  return <View className="items-center gap-4 px-8 py-10">
    <View>
      <StanleyMood mood={mood} size={92} />
      {Icon && <View style={styles.emptyBadge}><Icon size={18} color={stan.accent} strokeWidth={2} aria-hidden /></View>}
    </View>
    <View className="items-center gap-1.5">
      <Text accessibilityRole="header" lineBreakStrategyIOS="push-out" style={styles.emptyTitle}>{title}</Text>
      {description && <Text lineBreakStrategyIOS="push-out" style={styles.emptyBody}>{description}</Text>}
    </View>
    {children}
  </View>;
}

export function Loading() {
  // The shape of what is coming, so the page doesn't jump when it lands. It pulses; a spinner would blink between every state.
  return <View className="gap-5 py-2" accessible accessibilityRole="progressbar" accessibilityLabel="Loading" accessibilityState={{ busy: true }}>
    {[0.72, 0.56, 0.64].map(width => <View key={width} className="flex-row items-center gap-3">
      <Skeleton variant="pulse" className="size-12 rounded-full" />
      <View className="flex-1 gap-2">
        <Skeleton variant="pulse" className="h-3.5 rounded-md" style={{ width: `${width * 100}%` }} />
        <Skeleton variant="pulse" className="h-3 rounded-md" style={{ width: `${width * 62}%` }} />
      </View>
    </View>)}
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
    {success && <Animated.View entering={settleIn} style={[smooth, { backgroundColor: stan.successTint }]} className="rounded-xl px-3 py-2.5">
      <Copy role="status" className="success">{success}</Copy>
    </Animated.View>}
  </>;
}

export function Chip({ children }: { children: ReactNode }) {
  return <HeroChip variant="soft" color="accent" className="self-start"><HeroChip.Label>{children}</HeroChip.Label></HeroChip>;
}

export function Tags({ values }: { values: readonly string[] }) {
  return <View className="flex-row flex-wrap gap-1.5">
    {values.filter(Boolean).map(tag => <Chip key={tag}>{tag.replaceAll('_', ' ')}</Chip>)}
  </View>;
}

/** Someone with no photo: their initials in the brand face, on a Stan tint that's theirs on every screen. */
export function Avatar({ name, large = false, size = large ? 64 : 48 }: { name: string; large?: boolean; size?: number }) {
  // A handle like northlight.films reads as one word; a name gives two initials.
  const initials = name.trim().replace(/^@/, '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(word => word[0]?.toUpperCase()).join('');
  const tone = personTone(name);
  return <View aria-hidden style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: tone.fill }]}>
    <Text allowFontScaling={false} style={[styles.initials, { color: tone.ink, fontSize: Math.round(size * 0.36),
      letterSpacing: size > 40 ? -0.5 : 0 }]}>{initials || '·'}</Text>
  </View>;
}

export function SourceLink({ url, children }: { url: unknown; children?: ReactNode; className?: string }) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null;
  let host: string;
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { return null; }
  return <HeroButton variant="ghost" accessibilityRole="link" animation={buttonFeedback} className="min-h-11"
    onPress={() => void Linking.openURL(url).catch(() => {})}>
    <HeroButton.Label className="text-accent">{children ?? host}</HeroButton.Label><ArrowUpRight size={15} color={stan.accent} aria-hidden />
  </HeroButton>;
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
  panelTitle: { ...brandTypeface, fontSize: 19, lineHeight: 24, letterSpacing: -0.4, color: stan.ink },
  emptyBadge: { position: 'absolute', right: -8, bottom: 6, width: 36, height: 36, borderRadius: 18, alignItems: 'center',
    justifyContent: 'center', backgroundColor: '#ffffff', borderWidth: 1, borderColor: stan.tintLine, boxShadow: lift },
  emptyTitle: { ...brandTypeface, fontSize: 20, lineHeight: 25, letterSpacing: -0.45, color: stan.ink, textAlign: 'center' },
  emptyBody: { fontSize: 15, lineHeight: 21, color: stan.muted, textAlign: 'center', maxWidth: 300 },
  avatar: { alignItems: 'center', justifyContent: 'center', backgroundColor: stan.tint },
  initials: { ...brandTypeface, color: stan.accent },
});
