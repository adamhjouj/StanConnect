import { font, shadow, stan } from '../ui/theme';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { CreatorMatch, CreatorProfileStatus, InspoSuggestions } from '../../web/lib/contracts/creator-map';
import type { Me } from '../../web/lib/contracts/member';
import { instagramHandleInput, type PlacementStatus } from '../../web/lib/contracts/placement';
import { brandTypeface } from '../ui/BrandLockup';
import { pageVisible } from '../ui/environment';
import { Check, Plus, Search, X } from '../ui/glyphs';
import { Button, Link, ReadError, Waiting } from '../ui/Kit';
import { emphasise, PersonAvatar, StanButton } from '../ui/StanKit';
import { useErrorToast } from '../ui/toast';
import { StanleyFace, StanleyThinking } from './Stanley';
import { requestUuid, useAction, useRead, useRuntime } from './runtime';

const maxPicks = 12;
const maxSuggestions = 100; // The suggestions API accepts up to 100 handles to exclude.
const colors = { ink: stan.ink, muted: stan.muted, accent: stan.accent, soft: stan.soft, line: stan.line, page: stan.page };

type Pick = { handle: string; avatar?: string | null };

type PlacementOnboarding = {
  initial: string[];
  busy: boolean;
  onPicksChange: (inspirations: string[]) => void;
  onSubmit: (inspirations: string[]) => Promise<void>;
  onJoined: () => void;
  onSkip: (inspirations: string[]) => void;
};

export function PlacementPage({ me, onboarding }: { me: Me; onboarding?: PlacementOnboarding }) {
  const { request, refresh, navigate, accountPath, invitation } = useRuntime();
  const invite = invitation();
  const eligible = me.destination === '/placement' && (!invite || Boolean(onboarding));
  const read = useRead<PlacementStatus>(eligible ? '/me/placement' : null);
  const [progress, setProgress] = useState<PlacementStatus>();
  const action = useAction();
  const busy = action.busy || Boolean(onboarding?.busy);
  const state = progress ?? read.data;
  const joined = state?.status === 'joined' || Boolean(onboarding && me.membership?.status === 'admitted');

  useEffect(() => {
    if (onboarding) return;
    if (joined) {
      refresh();
      navigate('/profile', true);
    } else if (!eligible) {
      navigate(invite ?? accountPath(me.destination), true);
    }
  }, [accountPath, eligible, invite, joined, me.destination, navigate, onboarding, refresh]);

  // The web app has no safe-area provider; its page header already sits above this screen.
  const Frame = Platform.OS === 'web' || onboarding ? View : SafeAreaView;
  if (onboarding && joined) return <Frame style={[styles.page, styles.content]}>
    <Heading title="You’re in your Inspo Groups" description="You can edit your profile and choose what to share at any time." />
    <Button disabled={busy} onClick={onboarding.onJoined}>Open Profile</Button>
  </Frame>;
  if (!eligible || joined) return <Waiting />;
  if (!state && read.error) return <ReadError error={read.error} retry={read.refresh} />;
  if (!state) return <Waiting />;
  if (state.status !== 'ready') {
    return onboarding ? <InspoPicker initial={onboarding.initial} busy={busy} error={action.error}
      notice="Group placement is unavailable right now. You can still save your picks."
      onPicksChange={onboarding.onPicksChange} onSkip={onboarding.onSkip} onContinue={onboarding.onSkip} />
      : <Frame style={styles.page}><View style={styles.content}>
        <Heading title="Who inspires your videos?" description="Group placement is unavailable right now." />
        <Link to="/inspo">Join an Inspo Group by its handle</Link>
      </View></Frame>;
  }

  // Joining is one request: it returns 'joined' straight away.
  return <Frame style={styles.page}>
    <InspoPicker initial={onboarding?.initial.length ? onboarding.initial : me.onboarding?.inspirations ?? []}
      busy={busy} error={action.error}
      onPicksChange={onboarding?.onPicksChange}
      onSkip={onboarding?.onSkip}
      placement
      onContinue={inspirations => void action.run(async () => {
        await onboarding?.onSubmit(inspirations);
        setProgress(await request<PlacementStatus>('/me/placement', 'POST', { inspirations }));
      })} />
  </Frame>;
}

export function InspoPicker({ initial, busy, error, notice, onContinue, onPicksChange, onSkip, placement = false }: {
  initial: string[]; busy: boolean; error: string; onContinue: (handles: string[]) => void;
  notice?: string; onPicksChange?: (handles: string[]) => void; onSkip?: (handles: string[]) => void; placement?: boolean;
}) {
  const { request } = useRuntime();
  const [query, setQuery] = useState('');
  const [picks, setPicks] = useState<Pick[]>(() => initial.map(handle => ({ handle })));
  const [suggestions, setSuggestions] = useState<CreatorMatch[]>([]);
  const [page, setPage] = useState<{ id: string; exclude: string[] } | null>(() => ({ id: requestUuid(), exclude: [] }));
  const [end, setEnd] = useState<'failed' | 'unavailable' | 'exhausted' | null>(null);
  // Creators the member typed in themselves. Stanley has not suggested them, so he looks each one up.
  const [typedIn, setTypedIn] = useState<string[]>([]);
  const shown = useRef(new Set<string>());
  const viewport = useRef({ height: 0, offset: 0, content: 0 });
  const inlineError = useErrorToast(error);

  // Each page is one Stanley request. Poll it with the same key until Stanley replies.
  useEffect(() => {
    if (!page) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (pageVisible()) {
        try {
          const result = await request<InspoSuggestions>('/me/inspo-suggestions', 'POST', { exclude: page!.exclude }, page!.id);
          if (!active) return;
          if (result.status !== 'pending') {
            const added = result.status === 'ready' ? result.suggestions.filter(item => !shown.current.has(item.handle)) : [];
            added.forEach(item => shown.current.add(item.handle));
            setSuggestions(list => [...list, ...added].sort(byName));
            setEnd(result.status === 'ready' ? added.length ? null : 'exhausted' : result.status);
            setPage(null);
            return;
          }
        } catch {
          if (!active) return;
        }
      }
      timer = setTimeout(poll, 4000);
    }
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [page, request]);

  const search = query.trim().toLowerCase().replace(/^@/, '');
  const visible = search ? suggestions.filter(item => [item.handle, item.name ?? '', item.reason]
    .some(text => text.toLowerCase().includes(search))) : suggestions;
  const typed = handlesIn(query);
  const typedNew = typed.length === 1 && !picks.some(pick => pick.handle === typed[0])
    && !visible.some(item => item.handle === typed[0]) ? typed[0] : null;
  const full = picks.length >= maxPicks;

  function askStanley() {
    if (page || suggestions.length >= maxSuggestions) return;
    setEnd(null);
    setPage({ id: requestUuid(), exclude: [...new Set([...shown.current, ...picks.map(pick => pick.handle)])].slice(0, maxSuggestions) });
  }

  // Infinite scroll: near the bottom of the list, Stanley is asked for more creators automatically.
  function checkEnd() {
    const { height, offset, content } = viewport.current;
    if (!search && !end && height > 0 && offset + height >= content - 400) askStanley();
  }

  function add(items: Pick[]) {
    changePicks(items.reduce((next, item) => next.length >= maxPicks || next.some(pick => pick.handle === item.handle)
      ? next : [...next, item], picks));
  }
  function changePicks(next: Pick[]) {
    if (busy || next === picks) return;
    setPicks(next);
    onPicksChange?.(next.map(pick => pick.handle));
  }
  const remove = (handle: string) => changePicks(picks.filter(pick => pick.handle !== handle));
  const avatarFor = (handle: string) => suggestions.find(item => item.handle === handle)?.avatar;
  function submitQuery() {
    if (!typed.length || busy) return;
    add(typed.map(handle => ({ handle, avatar: avatarFor(handle) })));
    setTypedIn(list => [...new Set([...list, ...typed.filter(handle => !suggestions.some(item => item.handle === handle))])]);
    setQuery('');
    if (onPicksChange) Keyboard.dismiss();
  }

  return <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag" scrollEventThrottle={100}
      onLayout={event => { viewport.current.height = event.nativeEvent.layout.height; checkEnd(); }}
      onContentSizeChange={(_, height) => { viewport.current.content = height; checkEnd(); }}
      onScroll={({ nativeEvent }) => {
        viewport.current = { height: nativeEvent.layoutMeasurement.height, offset: nativeEvent.contentOffset.y,
          content: nativeEvent.contentSize.height };
        checkEnd();
      }}>
      {/* In onboarding the progress bar says where you are, so the heading needs no label above it. */}
      <Heading eyebrow={onPicksChange ? undefined : 'Inspo Groups'} title="Who *inspires* your videos?"
        description={`Pick up to ${maxPicks} creators you learn from. ${placement ? 'You join each one’s Inspo Group, with their latest videos.' : 'Your picks are saved as you go.'}`} />
      {notice && <Text style={styles.muted}>{notice}</Text>}

      <View style={styles.search}>
        <Search size={18} color={colors.muted} aria-hidden />
        <TextInput testID="inspo-search" value={query} onChangeText={setQuery} onSubmitEditing={submitQuery}
          placeholder="Search or type an Instagram handle" placeholderTextColor={stan.faint} accessibilityLabel="Search or add an Instagram handle"
          editable={!busy} autoCapitalize="none" autoCorrect={false} autoComplete="off" returnKeyType="done" maxLength={310}
          submitBehavior="submit" style={styles.searchInput} />
        {query ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={13} onPress={() => setQuery('')}
          style={({ pressed }) => pressed && styles.dim}>
          <X size={18} color={colors.muted} aria-hidden />
        </Pressable> : null}
      </View>

      {picks.length > 0 && <View style={styles.chips} accessibilityLabel="Selected creators">
        {picks.map(pick => <Chip key={pick.handle} pick={pick} onRemove={busy ? undefined : () => remove(pick.handle)} />)}
      </View>}

      {typedIn.filter(handle => picks.some(pick => pick.handle === handle)).map(handle => <CreatorLookup key={handle} handle={handle} />)}

      {typedNew && <Pressable accessibilityRole="button" disabled={busy || full} onPress={submitQuery}
        style={({ pressed }) => [styles.card, styles.row, pressed && styles.pressed, full && styles.disabled]}>
        <Photo handle={typedNew} size={44} />
        <View style={styles.grow}>
          <Text style={styles.name} numberOfLines={1}>Add @{typedNew}</Text>
          <Text style={styles.muted} numberOfLines={1}>{full ? `You can pick up to ${maxPicks} creators.` : 'Instagram creator'}</Text>
        </View>
        <Plus size={20} color={colors.accent} aria-hidden />
      </Pressable>}

      <View style={styles.sectionHeading}>
        <StanleyFace size={22} />
        <Text accessibilityRole="header" style={styles.section}>Suggested</Text>
        <Text style={styles.muted}>by Stanley</Text>
      </View>
      {visible.length > 0 && <View style={styles.card}>
        {visible.map((item, index) => {
          const selected = picks.some(pick => pick.handle === item.handle);
          const disabled = busy || (full && !selected);
          return <Pressable key={item.handle} accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled }}
            accessibilityLabel={`${item.name ? `${item.name}, ` : ''}@${item.handle}. ${item.reason}`}
            disabled={disabled} onPress={() => selected ? remove(item.handle) : add([{ handle: item.handle, avatar: item.avatar }])}
            style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.pressed, full && !selected && styles.disabled]}>
            <Photo handle={item.handle} uri={item.avatar} size={48} />
            <View style={styles.grow}>
              <Text style={styles.name} numberOfLines={1}>{item.name || `@${item.handle}`}</Text>
              {item.name ? <Text style={styles.handle} numberOfLines={1}>@{item.handle}</Text> : null}
              <Text style={styles.reason} numberOfLines={2}>{item.reason}</Text>
            </View>
            <View style={[styles.toggle, selected && styles.toggleOn]}>
              {selected ? <Check size={16} color={stan.ctaInk} aria-hidden /> : <Plus size={16} color={colors.accent} aria-hidden />}
            </View>
          </Pressable>;
        })}
      </View>}
      {search && !visible.length && !typedNew && !page && <Text style={styles.muted}>No suggestions match “{query.trim()}”.</Text>}

      {page ? <StanleyThinking label="Finding suggestions" />
        : end === 'unavailable' ? <Text style={styles.muted}>Suggestions are unavailable right now. Type a handle above.</Text>
          : end && suggestions.length < maxSuggestions ? <View style={styles.endRow}>
            <Text style={[styles.muted, styles.grow]}>{end === 'failed' ? 'Stanley couldn’t find suggestions this time.' : 'Stanley has no new suggestions.'}</Text>
            <StanButton label="Ask again" tone="soft" size="sm" inline onPress={askStanley} />
          </View> : null}

      {placement && !onSkip && <View style={styles.links}>
        <Link to="/profile">Edit your profile</Link>
      </View>}
    </ScrollView>

    <View style={styles.bar}>
      {inlineError ? <Text role="alert" style={styles.error}>{inlineError}</Text> : null}
      <Text style={[styles.muted, styles.count, styles.figures]}>{picks.length ? `${picks.length} of ${maxPicks} selected` : 'Pick at least one creator'}</Text>
      <View style={styles.primary}>
        <StanButton label={busy ? 'Joining…' : 'Continue'} size="lg" wide disabled={!picks.length || busy}
          onPress={() => onContinue(picks.map(pick => pick.handle))} />
      </View>
      {placement && <Text style={styles.fine}>Other members of these Inspo Groups can see that you joined.</Text>}
      {onSkip && <Pressable disabled={busy} accessibilityRole="button" onPress={() => onSkip(picks.map(pick => pick.handle))}
        style={({ pressed }) => [styles.skip, (pressed || busy) && styles.dim]}>
        <Text style={styles.skipText}>Skip for now</Text>
      </Pressable>}
    </View>
  </KeyboardAvoidingView>;
}

/**
 * A creator the member added by handle, as Stanley finds them: he is asked the moment they are added, and their name,
 * city and what they make land here when he answers. Nothing shows if he cannot be asked or finds nothing.
 */
function CreatorLookup({ handle }: { handle: string }) {
  const { request } = useRuntime();
  const [found, setFound] = useState<CreatorProfileStatus>({ status: 'pending' });
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await request<CreatorProfileStatus>('/me/creator-profile', 'POST', { handle });
        if (!active) return;
        setFound(result);
        if (result.status !== 'pending') return;
      } catch {
        if (!active) return;
      }
      timer = setTimeout(poll, 3000);
    }
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [handle, request]);
  if (found.status === 'unavailable' || found.status === 'failed') return null;
  const profile = found.status === 'ready' ? found.profile : null;
  return <View style={[styles.card, styles.row, styles.lookup]} accessible
    accessibilityLabel={profile ? [profile.name, `@${handle}`, profile.place?.name, profile.about].filter(Boolean).join('. ') : `Stanley is looking up @${handle}`}>
    <Photo handle={handle} uri={profile?.avatar} size={48} />
    <View style={styles.grow}>
      <Text style={styles.name} numberOfLines={1}>{profile?.name || `@${handle}`}</Text>
      {profile ? <>
        <Text style={styles.handle} numberOfLines={1}>{[`@${handle}`, profile.place?.name].filter(Boolean).join(' · ')}</Text>
        {profile.about ? <Text style={styles.reason}>{profile.about}</Text> : null}
      </> : <StanleyThinking compact label="Looking them up" />}
    </View>
  </View>;
}

/** Stanley's suggestions in alphabetical order, by the name each row shows (its handle when it has no name). */
function byName(a: CreatorMatch, b: CreatorMatch) {
  return (a.name || a.handle).localeCompare(b.name || b.handle, undefined, { sensitivity: 'base' });
}

/** Handles typed or pasted into search, separated by commas or spaces. */
function handlesIn(text: string) {
  return [...new Set(text.split(/[\s,]+/).flatMap(part => {
    const parsed = instagramHandleInput.safeParse(part);
    return parsed.success ? [parsed.data] : [];
  }))];
}

function Heading({ eyebrow, title, description }: { eyebrow?: string; title: string; description: string }) {
  return <View style={styles.heading}>
    {eyebrow && <Text style={styles.eyebrow}>{eyebrow}</Text>}
    <Text accessibilityRole="header" style={styles.title}>{emphasise(title)}</Text>
    <Text style={styles.description}>{description}</Text>
  </View>;
}

/** A creator's face, through the kit's one avatar. */
function Photo({ handle, uri, size }: { handle: string; uri?: string | null; size: number }) {
  return <PersonAvatar name={handle} uri={uri} handle={handle} size={size} />;
}

function Chip({ pick, onRemove }: { pick: Pick; onRemove?: () => void }) {
  return <View style={styles.chip}>
    <Photo handle={pick.handle} uri={pick.avatar} size={24} />
    <Text style={styles.chipText} numberOfLines={1}>@{pick.handle}</Text>
    {onRemove && <Pressable accessibilityRole="button" accessibilityLabel={`Remove @${pick.handle}`} hitSlop={15} onPress={onRemove}
      style={({ pressed }) => pressed && styles.dim}>
      <X size={15} color={colors.muted} aria-hidden />
    </Pressable>}
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page },
  content: { width: '100%', maxWidth: 672, alignSelf: 'center', gap: 16, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 32 },
  grow: { flex: 1, minWidth: 0 },
  heading: { gap: 6 },
  eyebrow: { color: colors.accent, fontSize: 14, fontFamily: font.semibold },
  title: { ...brandTypeface, color: stan.ink, fontSize: 32, lineHeight: 37, letterSpacing: -1 },
  description: { color: colors.muted, fontFamily: font.regular, fontSize: 17, lineHeight: 24 },
  muted: { color: colors.muted, fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
  error: { color: stan.danger, fontSize: 14, lineHeight: 20 },
  // Stan's field: white, a soft outline, their input radius.
  search: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 14, borderCurve: 'continuous',
    backgroundColor: stan.surface, borderWidth: 1.5, borderColor: stan.fieldLine },
  searchInput: { flex: 1, minWidth: 0, minHeight: 44, color: colors.ink, fontFamily: font.regular, fontSize: 17 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 4, paddingRight: 10, paddingVertical: 4,
    borderRadius: 999, backgroundColor: stan.tint },
  chipText: { flexShrink: 1, color: colors.accent, fontSize: 14, fontFamily: font.semibold },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  section: { ...brandTypeface, color: colors.ink, fontSize: 19, letterSpacing: -0.4 },
  card: { borderRadius: 24, borderCurve: 'continuous', backgroundColor: stan.surface, boxShadow: shadow.card },
  row: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  lookup: { alignItems: 'flex-start' },
  pressed: { backgroundColor: colors.soft },
  disabled: { opacity: 0.5 },
  dim: { opacity: 0.5 },
  skip: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  skipText: { color: colors.ink, fontSize: 16, fontFamily: font.medium },
  count: { textAlign: 'center' },
  figures: { fontVariant: ['tabular-nums'] },
  name: { color: colors.ink, fontSize: 16, fontFamily: font.semibold },
  handle: { color: colors.muted, fontFamily: font.regular, fontSize: 13 },
  reason: { color: colors.muted, fontFamily: font.regular, fontSize: 14, lineHeight: 19, marginTop: 2 },
  toggle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.tint },
  // Picked is Stan's mint, their colour for done.
  toggleOn: { backgroundColor: stan.cta },
  endRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  links: { gap: 4, marginTop: 8 },
  // A hairline over the bar, as an iOS toolbar has, so the list scrolling under it reads as going on rather than cut off.
  bar: { gap: 8, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8, backgroundColor: colors.page,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  barRow: { width: '100%', maxWidth: 632, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 12 },
  primary: { width: '100%', maxWidth: 632, alignSelf: 'center' },
  fine: { width: '100%', maxWidth: 632, alignSelf: 'center', color: colors.muted, fontFamily: font.regular, fontSize: 12, lineHeight: 16 },
});
