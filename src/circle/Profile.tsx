import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View,
  type GestureResponderEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CircleDirectory } from '../../web/lib/contracts/member';
import type { Meet } from '../../web/lib/contracts/meet';
import { Instagram, Link2, MapPin, Sparkle, TikTok, Trophy, UsersRound, X, YouTube, type Glyph } from '../ui/glyphs';
import { easeOut, pop } from '../ui/nativeMotion';
import { useAvatar } from '../ui/avatar';
import { Chip, CountUp, Highlight, PersonAvatar, Press, StanButton } from '../ui/StanKit';
import { font, gloss, glossLocations, palette, radius, shadow, stan, type } from '../ui/theme';
import { useRead, useRuntime } from './runtime';
import { useCircleSession } from './StanConnect';

/**
 * One profile for everyone you can tap: a member in your circle, a creator who inspires you, a contact on your globe, or
 * you. Every screen hands over what it knows about the person; this fills in the rest from the circle and Meet, and shows
 * it on one Stan creator card that grows out of whatever was tapped.
 */
export type ProfilePerson = {
  /** Stable across screens, so the same person opens the same card. */
  key: string;
  kind: 'member' | 'creator' | 'contact' | 'you';
  name: string;
  handle?: string | null;
  photo?: string | null;
  userId?: string;
  place?: string | null;
  /** What they make, in a line: a bio, what a creator is known for, why Stanley matched them. */
  knownFor?: string | null;
  tags?: readonly string[];
  platforms?: readonly { platform: string; url: string }[];
  stats?: readonly { value: number; label: string }[];
  /** Creators you are both inspired by, as handles. */
  shared?: readonly string[];
  /** Where they stand right now, in a line ("2nd this week · 10 XP behind Maya"). */
  standing?: string | null;
  /** How you know them, in a few words ("In your contacts"). */
  tie?: string | null;
  /** The card's one mint action, when the screen knows a better one than the default. */
  action?: { label: string; onPress: () => void } | null;
  /** Tools that belong to this person on this screen only, under the card (a contact's linked profiles). */
  extra?: ReactNode;
};

/** Where the tap landed, so the card can grow out of it. Any press event will do. */
export type ProfileOrigin = Pick<GestureResponderEvent['nativeEvent'], 'pageX' | 'pageY'> | null | undefined;

type Open = (person: ProfilePerson, from?: ProfileOrigin) => void;
const ProfileContext = createContext<{ open: Open; close: () => void } | null>(null);

/** Opens someone's profile card. Outside the member area, where there is no card, it does nothing. */
export function useProfile() {
  return useContext(ProfileContext)?.open ?? noop;
}
function noop() {}

/** A member of your circle as the card wants them, from anything that names one: a leaderboard entry, a Meet pitch, a post. */
export function memberProfile(member: { userId: string; name: string; handle?: string | null }, me?: string | null,
  more?: Partial<ProfilePerson>): ProfilePerson {
  return { key: `member:${member.userId}`, kind: member.userId === me ? 'you' : 'member', userId: member.userId,
    name: member.name, handle: member.handle, ...more };
}

/** The handle as it reads on the card: with its @, once. */
export function at(handle: string) {
  return `@${handle.replace(/^@/, '')}`;
}

const platformGlyphs: Record<string, Glyph> = { Instagram, TikTok, YouTube };
/** Names the platform a link points at, for the round link buttons on the card. */
export function platformOf(url: string) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (/instagram\.com$/.test(host)) return 'Instagram';
    if (/tiktok\.com$/.test(host)) return 'TikTok';
    if (/youtube\.com$|youtu\.be$/.test(host)) return 'YouTube';
    return host;
  } catch {
    return 'Link';
  }
}

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<{ person: ProfilePerson; from: ProfileOrigin; id: number } | null>(null);
  const open = useCallback<Open>((person, from) => setShown(current => ({ person, from, id: (current?.id ?? 0) + 1 })), []);
  const close = useCallback(() => setShown(null), []);
  return <ProfileContext value={{ open, close }}>
    {children}
    {shown && <ProfileSheet key={shown.id} person={shown.person} from={shown.from} onClosed={close} />}
  </ProfileContext>;
}

/** Fills in what the tapping screen didn't know: a member's bio, tags, links and city from the circle, and your ties from Meet. */
function useFilledIn(person: ProfilePerson): ProfilePerson {
  const { read } = useCircleSession();
  const me = read.data;
  const { navigate, openExternal } = useRuntime();
  const memberId = person.kind === 'member' ? person.userId ?? null : null;
  const circle = useRead<CircleDirectory>(memberId ? '/circle' : null).data;
  const meet = useRead<Meet>(memberId ? '/meet' : null).data;
  const card = memberId ? circle?.members.find(member => member.userId === memberId) : undefined;
  const tie = memberId ? meet?.ties.find(entry => entry.userId === memberId) : undefined;
  const match = memberId ? meet?.matches.find(entry => entry.userId === memberId) : undefined;
  const pitched = memberId ? meet?.received.find(entry => entry.userId === memberId) : undefined;
  const visit = (url: string) => void (openExternal ? openExternal(url) : Linking.openURL(url)).catch(() => {});
  const inspirations = me?.onboarding?.inspirations ?? [];
  const handle = person.handle?.replace(/^@/, '') ?? null;
  const instagram = handle && person.kind !== 'member' && person.kind !== 'you' ? `https://www.instagram.com/${encodeURIComponent(handle)}/` : null;

  const filled: ProfilePerson = {
    ...person,
    handle: handle ?? (match?.handle || pitched?.handle || null),
    place: person.place ?? (card?.city || null),
    knownFor: person.knownFor ?? (card?.bio || null),
    tags: person.tags?.length ? person.tags : card ? [...card.nicheTags, ...card.formatTags] : [],
    platforms: person.platforms?.length ? person.platforms
      : card ? card.links.map(url => ({ platform: platformOf(url), url }))
        : instagram ? [{ platform: 'Instagram', url: instagram }] : [],
    shared: person.shared?.length ? person.shared : tie?.inspo ?? [],
    tie: person.tie ?? (tie?.contact ? 'In your contacts'
      : tie?.mutualContacts ? `${tie.mutualContacts} mutual contact${tie.mutualContacts > 1 ? 's' : ''}`
        : person.kind === 'creator' && handle && inspirations.includes(handle) ? 'One of your inspirations'
          : card?.completedMeeting ? 'Has met someone through Stan Connect' : null),
  };
  // The one thing to do next with them, if the screen didn't name one.
  filled.action = person.action !== undefined ? person.action
    : person.kind === 'you' ? { label: 'Edit your profile', onPress: () => navigate('/profile') }
      : match ? { label: match.plan?.status === 'planned' ? 'See your meetup' : 'Plan your meetup', onPress: () => navigate('/meet') }
        : pitched ? { label: 'See their pitch', onPress: () => navigate('/meet') }
          : memberId ? { label: 'See full profile', onPress: () => navigate(`/circle/members/${memberId}`) }
            : instagram ? { label: 'Watch on Instagram', onPress: () => visit(instagram) }
              : null;
  // The action already opens Instagram, so a second Instagram button would only repeat it.
  if (filled.action?.label === 'Watch on Instagram') filled.platforms = filled.platforms?.filter(link => link.platform !== 'Instagram');
  return filled;
}

const kindLabels: Record<ProfilePerson['kind'], { emoji: string; label: string }> = {
  member: { emoji: '👋', label: 'On Stan Connect' },
  creator: { emoji: '✨', label: 'Inspiration' },
  contact: { emoji: '📇', label: 'Contact' },
  you: { emoji: '⭐️', label: 'You' },
};

/**
 * Stan's creator card, as their home page shows creators: the person's photo filling the top, their name in white over
 * it, their handle and a white tag; under it what they make, real numbers, who you both follow and one mint action. It
 * grows out of the tap with Stan's overshoot and leaves the way it came; Reduce Motion fades it. A screen that owns the
 * selection (the globe) renders it directly; everywhere else opens it through `useProfile`.
 */
export function ProfileSheet({ person: given, from, onClosed }: { person: ProfilePerson; from?: ProfileOrigin; onClosed: () => void }) {
  const person = useFilledIn(given);
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const still = useReducedMotion();
  const progress = useSharedValue(0);
  const drag = useSharedValue(0);
  const origin = useSharedValue({ x: 0, y: 0 });
  const leaving = useSharedValue(false);

  // It leaves the way it came, back into the tap, and only then goes.
  const close = () => {
    if (leaving.get()) return;
    leaving.set(true);
    progress.set(withTiming(0, { duration: still ? 160 : 240, easing: easeOut }, done => { if (done) scheduleOnRN(onClosed); }));
  };
  // The photo drags the card down; let go far or fast enough and it closes, otherwise it springs back.
  const pan = usePanGesture({
    activeOffsetY: 8,
    failOffsetX: [-14, 14],
    onUpdate: ({ translationY }) => { drag.set(Math.max(0, translationY)); },
    onDeactivate: ({ translationY, velocityY, canceled }) => {
      if (!canceled && (translationY > 90 || velocityY > 700)) scheduleOnRN(close);
      else drag.set(withTiming(0, { duration: 260, easing: pop }));
    },
  });

  // Measured once the card has its place: the offset from its centre back to the finger.
  const arrive = (centreX: number, centreY: number) => {
    if (progress.get() > 0 || leaving.get()) return;
    origin.set(from && Number.isFinite(from.pageX) ? { x: from.pageX - centreX, y: from.pageY - centreY } : { x: 0, y: screen.height * 0.4 });
    progress.set(withTiming(1, { duration: still ? 180 : 460, easing: still ? easeOut : pop }));
  };
  const veil = useAnimatedStyle(() => ({ opacity: Math.min(1, progress.value) }));
  const grow = useAnimatedStyle(() => {
    const p = progress.value;
    if (still) return { opacity: Math.min(1, p), transform: [{ translateY: drag.value }] };
    return {
      opacity: Math.min(1, p * 2.5),
      transform: [{ translateX: origin.value.x * (1 - p) }, { translateY: origin.value.y * (1 - p) + drag.value },
        { scale: 0.3 + 0.7 * p }, { rotate: `${-5 * (1 - p)}deg` }],
    };
  });

  const kind = kindLabels[person.kind];
  const heroHeight = Math.min(320, Math.round(screen.height * 0.36));
  const photo = useAvatar(person.photo, person.handle);
  const stats = person.stats?.filter(stat => Number.isFinite(stat.value)) ?? [];
  return <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={close}>
    <GestureHandlerRootView style={styles.root}>
    <Animated.View style={[StyleSheet.absoluteFill, styles.veil, veil]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close profile" style={StyleSheet.absoluteFill} onPress={close} />
    </Animated.View>
    <Animated.View accessibilityViewIsModal onAccessibilityEscape={close}
      onLayout={({ nativeEvent: { layout } }) => arrive(layout.x + layout.width / 2, layout.y + layout.height / 2)}
      style={[styles.card, { bottom: insets.bottom + 10, maxHeight: screen.height - insets.top - insets.bottom - 30 }, grow]}>
      <GestureDetector gesture={pan}>
      <View style={[styles.hero, { height: heroHeight }]}>
        {photo.uri
          ? <Image key={photo.uri} source={{ uri: photo.uri }} onLoad={photo.onLoad} onError={photo.onError} accessibilityIgnoresInvertColors
            style={StyleSheet.absoluteFill} resizeMode="cover" />
          : <LinearGradient colors={gloss} locations={glossLocations} style={[StyleSheet.absoluteFill, styles.noPhoto]}>
            <View style={styles.bigFace}><PersonAvatar name={person.name} size={132} ring={stan.onBrand} ringWidth={4} /></View>
            <Sparkle size={26} color={palette.gold} weight="fill" style={styles.sparkleOne} aria-hidden />
            <Sparkle size={16} color={stan.cta} weight="fill" style={styles.sparkleTwo} aria-hidden />
          </LinearGradient>}
        <LinearGradient pointerEvents="none" colors={['rgba(19, 31, 96, 0)', 'rgba(19, 31, 96, 0.78)']} locations={[0.35, 1]}
          style={StyleSheet.absoluteFill} />
        <View style={styles.grabber} />
        <Press onPress={close} label="Close profile" sink={0.9} style={styles.close}>
          <X size={18} color={stan.onBrand} aria-hidden />
        </Press>
        <View style={styles.heroText}>
          <Text accessibilityRole="header" numberOfLines={2} style={styles.name}>{person.name}</Text>
          {!!person.handle && <Text numberOfLines={1} style={styles.handle}>{at(person.handle)}</Text>}
          <View style={styles.heroTags}>
            <Chip emoji={kind.emoji} label={kind.label} tone="white" />
            {!!person.place && <View style={styles.place}>
              <MapPin size={14} color={stan.onBrand} weight="fill" aria-hidden />
              <Text numberOfLines={1} style={styles.placeText}>{person.place}</Text>
            </View>}
          </View>
        </View>
        {!!person.shared?.length && <View style={styles.sticker}>
          <Text style={styles.stickerLabel}>Both inspired by</Text>
          <Text numberOfLines={1} style={styles.stickerHandle}>{at(person.shared[0]!)}</Text>
        </View>}
      </View>
      </GestureDetector>
      <ScrollView style={styles.bodyScroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}>
        {!!person.knownFor && <View style={styles.block}>
          <Text style={type.eyebrow}>Known for</Text>
          <Text style={styles.knownFor}>{person.knownFor}</Text>
        </View>}
        {!!person.tags?.length && <View style={styles.tags}>
          {person.tags.slice(0, 5).map(tag => <Chip key={tag} label={tag} tone="tint" small />)}
        </View>}
        {!!person.standing && <View style={styles.standing}>
          <Trophy size={18} color={palette.navy} weight="fill" aria-hidden />
          <Text style={styles.standingText}>{person.standing}</Text>
        </View>}
        {stats.length > 0 && <View style={styles.stats}>
          {stats.slice(0, 3).map((stat, index) => <View key={stat.label} style={styles.stat}>
            <CountUp value={stat.value} delay={still ? 0 : 260 + index * 90} style={styles.statValue} />
            <Text style={styles.statLabel}>{stat.label}</Text>
          </View>)}
        </View>}
        {(!!person.tie || (person.shared?.length ?? 0) > 1) && <View style={styles.tie}>
          <UsersRound size={18} color={stan.accent} weight="fill" aria-hidden />
          <Text style={styles.tieText}>
            {person.tie}{person.tie && (person.shared?.length ?? 0) > 1 ? ' · ' : ''}
            {(person.shared?.length ?? 0) > 1 && <>Both inspired by <Text style={styles.tieStrong}>
              {person.shared!.slice(0, 2).map(at).join(' and ')}</Text></>}
          </Text>
        </View>}
        {!!person.platforms?.length && <View style={styles.platforms}>
          {person.platforms.slice(0, 4).map(link => {
            const Icon = platformGlyphs[link.platform] ?? Link2;
            return <Press key={link.url} role="link" label={`${person.name} on ${link.platform}`} sink={0.9}
              onPress={() => void Linking.openURL(link.url).catch(() => {})} style={styles.platform}>
              <Icon size={18} color={stan.ink} weight="fill" aria-hidden />
              <Text numberOfLines={1} style={styles.platformText}>{link.platform}</Text>
            </Press>;
          })}
        </View>}
        {person.extra}
      </ScrollView>
      {person.action && <View style={styles.footer}>
        <StanButton label={person.action.label} tone="cta" size="lg" wide
          onPress={() => { const run = person.action!.onPress; close(); run(); }} />
      </View>}
      {!person.action && !person.knownFor && !stats.length && <Highlight style={styles.quiet}>
        <Text style={styles.quietText}>Stanley is still getting to know {person.kind === 'contact' ? 'this contact' : 'them'}.</Text>
      </Highlight>}
    </Animated.View>
    </GestureHandlerRootView>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  veil: { backgroundColor: 'rgba(19, 31, 96, 0.5)' },
  card: { position: 'absolute', left: 10, right: 10, borderRadius: radius.large, borderCurve: 'continuous', overflow: 'hidden',
    backgroundColor: stan.surface, boxShadow: shadow.onBrand },
  hero: { justifyContent: 'flex-end', backgroundColor: stan.night, zIndex: 2 },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  bigFace: { marginBottom: 70 },
  sparkleOne: { position: 'absolute', top: 44, left: 52, transform: [{ rotate: '-12deg' }] },
  sparkleTwo: { position: 'absolute', top: 92, right: 70 },
  grabber: { position: 'absolute', top: 8, alignSelf: 'center', width: 40, height: 5, borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.6)' },
  close: { position: 'absolute', top: 14, right: 14, width: 34, height: 34, borderRadius: 17, alignItems: 'center',
    justifyContent: 'center', backgroundColor: 'rgba(19, 31, 96, 0.35)' },
  heroText: { paddingHorizontal: 20, paddingBottom: 18, gap: 2 },
  name: { fontFamily: font.heavy, fontSize: 30, lineHeight: 34, letterSpacing: -0.8, color: stan.onBrand },
  handle: { fontFamily: font.semibold, fontSize: 16, color: 'rgba(255, 255, 255, 0.72)' },
  heroTags: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  placeText: { fontFamily: font.semibold, fontSize: 14, color: stan.onBrand, flexShrink: 1 },
  sticker: { position: 'absolute', right: 16, bottom: -18, maxWidth: 160, paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 14, borderCurve: 'continuous', backgroundColor: stan.cream, transform: [{ rotate: '5deg' }], boxShadow: shadow.onBrand },
  stickerLabel: { fontFamily: font.bold, fontSize: 11, color: stan.muted },
  stickerHandle: { fontFamily: font.heavy, fontSize: 14, color: stan.ink },
  bodyScroll: { flexGrow: 0 },
  body: { padding: 20, paddingTop: 22, gap: 16 },
  block: { gap: 4 },
  knownFor: { fontFamily: font.regular, fontSize: 16, lineHeight: 23, color: stan.ink },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  standing: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12,
    borderRadius: radius.tile, borderCurve: 'continuous', backgroundColor: palette.goldSoft },
  standingText: { flex: 1, fontFamily: font.bold, fontSize: 14, lineHeight: 19, color: palette.navy },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, paddingVertical: 12, paddingHorizontal: 12, borderRadius: radius.tile, borderCurve: 'continuous',
    backgroundColor: stan.cream, gap: 2 },
  statValue: { ...type.figure },
  statLabel: { fontFamily: font.semibold, fontSize: 12, color: stan.muted },
  tie: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.tile, borderCurve: 'continuous',
    backgroundColor: stan.tint },
  tieText: { flex: 1, fontFamily: font.semibold, fontSize: 14, lineHeight: 19, color: stan.accentInk },
  tieStrong: { fontFamily: font.heavy },
  platforms: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  platform: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill,
    borderWidth: 1.5, borderColor: stan.line },
  platformText: { fontFamily: font.bold, fontSize: 14, color: stan.ink, maxWidth: 140 },
  footer: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 20 },
  quiet: { margin: 20, marginTop: 0, paddingVertical: 8, paddingHorizontal: 12 },
  quietText: { fontFamily: font.semibold, fontSize: 14, color: stan.accentInk },
});
