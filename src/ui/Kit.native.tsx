import { Avatar as HeroAvatar } from 'heroui-native/avatar';
import { Button as HeroButton } from 'heroui-native/button';
import { Card } from 'heroui-native/card';
import { Chip as HeroChip } from 'heroui-native/chip';
import { useThemeColor } from 'heroui-native/hooks';
import { Spinner } from 'heroui-native/spinner';
import { Typography } from 'heroui-native/text';
import { useEffect, type ReactNode } from 'react';
import { AccessibilityInfo, Linking, Pressable, View } from 'react-native';
import { errorMessage, RequestError, useRuntime } from '../circle/runtime';
import { brandTypeface } from './BrandLockup';
import { Copy, Disclosure, textChildren } from './Content.native';
import { useSubmit } from './Form.native';
import { useErrorToast } from './toast.native';
import { ArrowUpRight, ChevronRight, Coffee, LucideProvider, type LucideIcon } from './icons';
import { buttonFeedback } from './nativeMotion';

/** iOS rounds its cards with a continuous curve; a class can't ask for one. HeroUI's Card already does. */
const smooth = { borderCurve: 'continuous' } as const;
/** A label that counts down keeps its width. */
const figures = { fontVariant: ['tabular-nums'] } as const;

export function Link({ to, children, replace = false, current, className }: {
  to: string; children: ReactNode; className?: string; replace?: boolean; current?: boolean;
}) {
  const { navigate } = useRuntime();
  const isPanel = className?.split(' ').includes('panel');
  return <Pressable accessibilityRole="link" accessibilityState={current === undefined ? undefined : { selected: current }}
    onPress={() => navigate(to, replace)} className={isPanel ? 'rounded-2xl active:opacity-75' : 'min-h-11 justify-center active:opacity-70'}>
    {isPanel ? <Card className="min-h-11 flex-row items-center gap-3 rounded-2xl border border-border">
      {/* The disclosure chevron is as faint as the one in a system list, so it never competes with the row's text. */}
      <View className="min-w-0 flex-1 gap-2">{textChildren(children)}</View><ChevronRight size={16} color="#c4c2cc" strokeWidth={2.5} aria-hidden />
    </Card> : <View className="flex-row flex-wrap items-center gap-1.5">
      {/* An icon with no colour of its own would draw black, so it takes the link's. */}
      <LucideProvider color="#5141ca">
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
  return <HeroButton variant={tone} isDisabled={disabled} animation={buttonFeedback} className="h-auto py-2" style={{ minHeight: 48 }}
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

/** `back` is for the web. On a phone the header's chevron and the edge swipe go back; a link here would push a second copy of the page. */
export function PageHeading({ eyebrow, title, description }: { eyebrow?: string; title: string; description?: string; back?: string }) {
  return <View className="min-w-0 shrink gap-2">
    {eyebrow && <Typography type="body-sm" weight="semibold" className="text-accent">{eyebrow}</Typography>}
    <Typography.Heading type="h2" accessibilityRole="header" style={{ ...brandTypeface, letterSpacing: -0.9 }}>{title}</Typography.Heading>
    {description && <Typography color="muted">{description}</Typography>}
  </View>;
}

export function Panel({ title, description, children, id }: {
  title?: string; description?: ReactNode; children?: ReactNode; id?: string; className?: string;
}) {
  return <Card nativeID={id} className="gap-3 rounded-2xl border border-border">
    {title && <Card.Title accessibilityRole="header">{title}</Card.Title>}
    {description && <Card.Description>{description}</Card.Description>}
    {textChildren(children)}
  </Card>;
}

export function Empty({ title, description, icon: Icon = Coffee, children }: {
  title: string; description?: string; icon?: LucideIcon; children?: ReactNode;
}) {
  return <Card className="items-start gap-3 rounded-2xl border border-border">
    <View className="size-11 items-center justify-center rounded-full bg-default"><Icon size={22} color="#5141ca" aria-hidden /></View>
    <Card.Title accessibilityRole="header">{title}</Card.Title>
    {description && <Card.Description>{description}</Card.Description>}{children}
  </Card>;
}

export function Loading() {
  return <View className="items-center gap-2 p-6" accessible accessibilityLabel="Loading" accessibilityState={{ busy: true }}>
    <Spinner /><Typography type="body-sm" color="muted">Loading…</Typography>
  </View>;
}

export function ReadError({ error, retry, publicMissing = false }: { error: unknown; retry?: () => void; publicMissing?: boolean }) {
  if (publicMissing && error instanceof RequestError && [403, 404].includes(error.status ?? 0)) return <NotFound />;
  return <Empty title="This page couldn’t load" description={errorMessage(error)}>
    {retry && <Button onClick={retry}>Try again</Button>}
  </Empty>;
}

export function NotFound() {
  return <Empty title="We couldn’t find that page" description="The page may have moved or access may have changed.">
    <LinkButton to="/">Go to Stan CONNECT</LinkButton>
  </Empty>;
}

export function Feedback({ busy, error, success }: { busy?: boolean; error?: string; success?: string }) {
  useErrorToast(error);
  // iOS has no live regions, so VoiceOver is told when something succeeds.
  useEffect(() => { if (success) AccessibilityInfo.announceForAccessibility(success); }, [success]);
  return <>
    {busy && <View className="flex-row items-center gap-2"><Spinner size="sm" /><Copy role="status">Working…</Copy></View>}
    {success && <View style={smooth} className="rounded-xl bg-[#edf7f2] px-3 py-2.5"><Copy role="status" className="success">{success}</Copy></View>}
  </>;
}

export function Chip({ children }: { children: ReactNode }) {
  return <HeroChip className="self-start"><HeroChip.Label>{children}</HeroChip.Label></HeroChip>;
}

export function Tags({ values }: { values: readonly string[] }) {
  return <View className="flex-row flex-wrap gap-1.5">
    {values.filter(Boolean).map(tag => <Chip key={tag}>{tag.replaceAll('_', ' ')}</Chip>)}
  </View>;
}

export function Avatar({ name, large = false }: { name: string; large?: boolean }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]?.toUpperCase()).join('');
  return <HeroAvatar size={large ? 'lg' : 'md'} aria-hidden><HeroAvatar.Fallback>{initials || '·'}</HeroAvatar.Fallback></HeroAvatar>;
}

export function SourceLink({ url, children }: { url: unknown; children?: ReactNode; className?: string }) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null;
  let host: string;
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { return null; }
  return <HeroButton variant="ghost" accessibilityRole="link" animation={buttonFeedback} className="min-h-11"
    onPress={() => void Linking.openURL(url).catch(() => {})}>
    <HeroButton.Label className="text-accent">{children ?? host}</HeroButton.Label><ArrowUpRight size={15} color="#5141ca" aria-hidden />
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
