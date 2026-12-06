import { brand, creatorHue, font, palette, shadow, stan, type } from '../ui/theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import { router, Stack } from 'expo-router';
import { PressableFeedback } from 'heroui-native/pressable-feedback';
import { Typography } from 'heroui-native/text';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { ActionSheetIOS, Image, Keyboard, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
  type GestureResponderEvent, type ScrollViewProps } from 'react-native';
import Animated, { LayoutAnimationConfig, useAnimatedStyle, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { groupXp, type CreatorFeed, type CreatorGroup, type CreatorPost, type GroupCheckin, type GroupLeaderboard, type Inbox,
  type NetworkActivityFeed } from '../../web/lib/contracts/feed';
import type { ContactEdges } from '../../web/lib/contracts/contacts';
import type { Me } from '../../web/lib/contracts/member';
import type { Meet } from '../../web/lib/contracts/meet';
import type { MessagePage, MessagePartner, RoundMessage } from '../../web/lib/contracts/round';
import { useKeyboardHeight } from '../ui/keyboard';
import { useMapInsets } from '../creator-map/insets';
import { findPerson, type LngLat, type WebPerson } from '../creator-map/people';
import { StageList, type StageScroll } from '../creator-map/StageList';
import { NetworkPulse, NetworkPulsePending } from './NetworkPulse';
import { Copy } from '../ui/Content';
import { pageVisible } from '../ui/environment';
import { InstagramVideo } from './InstagramVideo';
import { Cheer } from './Alive';
import { CaughtUp, PostCard } from './FeedCards';
import { ClimbToast, rankOf, StandingCard, Standings, StandingsPending } from './Leaderboard';
import { memberProfile, ProfileProvider, useProfile } from './Profile';
import { Segments, TabPage, usePullRefresh } from './TabPage';
import { useMatchMessages } from './Rounds';
import { Arriving, GroupSettingUp } from './GroupSetup';
import { StanleyFace, StanleyThinking } from './Stanley';
import { askStanley, markStanleySeen, stanleyCity, StanleyButton, useStanley } from './StanleyChat';
import { Field, Form, Input } from '../ui/Form';
import { Avatar, Bone, Button, Empty, Feedback, Link, LinkButton, NotFound, PageHeading, Pending, ReadError } from '../ui/Kit';
import { BubbleBadge, Chip, emphasise, PersonAvatar, Press, SectionHeader, StanButton, StanCard } from '../ui/StanKit';
import { photoAddress, useAvatar } from '../ui/avatar';
import { StanArt } from '../ui/StanArt';
import { ArrowRight, ArrowUp, ArrowUpRight, Bell, ChevronLeft, Clapperboard, Inbox as InboxIcon, MapPin, MessagesSquare, Plus, Search, UsersRound, X, type Glyph } from '../ui/glyphs';
import { buttonFeedback, landInAfter, riseIn } from '../ui/nativeMotion';
import { dateOnly, requestUuid, stringValue, titleCase, TORONTO, useAction, useRead, useRuntime } from './runtime';

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TORONTO });
const shortDate = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', timeZone: TORONTO });
const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TORONTO });
const styles = StyleSheet.create({
  // Every list row: a 48 avatar, 12 to the text, and a divider that starts where the text does.
  row: { minHeight: 76, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  rowTitle: { flex: 1, minWidth: 0, fontFamily: font.regular, fontSize: 16, lineHeight: 21, color: stan.ink },
  rowStrong: { fontFamily: font.semibold },
  rowWhen: { fontFamily: font.regular, fontSize: 14, lineHeight: 21, color: stan.faint, fontVariant: ['tabular-nums'] },
  rowDetail: { fontFamily: font.regular, fontSize: 15, lineHeight: 20, color: stan.muted },
  rowAccent: { color: stan.accent },
  groupsLead: { paddingHorizontal: 16, paddingBottom: 6, fontFamily: font.semibold, fontSize: 17, lineHeight: 23, color: stan.onBrandSoft },
  joinPanel: { gap: 12, marginHorizontal: 16, marginBottom: 16, padding: 16, borderRadius: 20, borderCurve: 'continuous', backgroundColor: stan.page },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, rowGap: 20, paddingHorizontal: 16, paddingTop: 16 },
  groupsSection: { gap: 10, paddingHorizontal: 16, paddingTop: 30 },
  groupsDiscover: { paddingHorizontal: 16, paddingTop: 12 },
  tile: { gap: 2 },
  // A white border and Stan's soft shadow, so the cover sits on the page like a printed card.
  tileCover: { aspectRatio: 1, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
    marginBottom: 10, borderWidth: 4, borderColor: stan.surface, boxShadow: shadow.card },
  tileBlur: { transform: [{ scale: 1.3 }] },
  duotone: { mixBlendMode: 'color' },
  tileFace: { borderRadius: 40, padding: 3, backgroundColor: 'rgba(255,255,255,0.9)' },
  tileBadge: { position: 'absolute', top: 10, left: 10, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10,
    backgroundColor: 'rgba(17,13,36,0.35)' },
  tileBadgeFresh: { backgroundColor: stan.surface },
  tileBadgeWorking: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 3 },
  tileBadgeText: { fontSize: 12, fontFamily: font.bold, color: stan.onBrand, fontVariant: ['tabular-nums'] },
  tileBadgeTextFresh: { color: stan.accent },
  tileHome: { position: 'absolute', bottom: 10, alignSelf: 'center' },
  tileHandle: { fontSize: 15, lineHeight: 20, fontFamily: font.semibold, color: stan.ink },
  tileKnown: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: stan.muted },
  sheetClose: { position: 'absolute', top: 14, right: 16, zIndex: 1, width: 30, height: 30, borderRadius: 15, alignItems: 'center',
    justifyContent: 'center', backgroundColor: stan.soft },
  sheetBody: { paddingHorizontal: 16, paddingBottom: 24 },
  sheetHero: { alignItems: 'center', gap: 8, paddingTop: 24, paddingBottom: 20 },
  sheetWho: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: stan.ink, textAlign: 'center' },
  sheetActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 8, paddingTop: 6 },
  sheetFoot: { gap: 8, paddingTop: 12 },
  sheetSegments: { marginBottom: 20 },
  board: { gap: 16 },
  boardNote: { fontSize: 13, lineHeight: 18 },
  boardPosts: { paddingTop: 12 },
  boardComposer: { marginHorizontal: -12 },
  groupPost: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10 },
  postDividerInset: { marginLeft: 46 },
  postDate: { fontSize: 13, fontFamily: font.medium, color: stan.faint, paddingHorizontal: 4 },
  postPhoto: { width: 200, aspectRatio: 3 / 4, marginTop: 8, borderRadius: 18, borderCurve: 'continuous', backgroundColor: stan.soft },
  // Stan's field: white, a soft outline, their input radius.
  searchField: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, marginHorizontal: 16, marginTop: 12, marginBottom: 8,
    paddingHorizontal: 14, borderRadius: 14, borderCurve: 'continuous', backgroundColor: stan.surface, borderWidth: 1.5,
    borderColor: stan.fieldLine },
  searchInput: { flex: 1, height: 46, fontFamily: font.regular, fontSize: 17, color: stan.ink },
  noMatch: { paddingHorizontal: 24, paddingTop: 24 },
  newHero: { alignItems: 'center', gap: 10, paddingTop: 8, paddingBottom: 8 },
  newAt: { ...type.title, fontSize: 38, lineHeight: 44, color: stan.onBrand },
  newBody: { maxWidth: 300 },
  center: { textAlign: 'center' },
  left: { textAlign: 'left' },
  discover: { gap: 12, paddingTop: 18 },
  discoverCard: { paddingHorizontal: 14, paddingVertical: 4 },
  discoverRow: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12 },
  discoverWho: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  discoverDivider: { marginLeft: 52 },
  listSection: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 6 },
  pinned: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  rowPressed: { backgroundColor: stan.soft },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  // Sits on the avatar's shoulder, ringed in the page colour, as a badge does.
  unread: { position: 'absolute', top: 0, right: -1, width: 14, height: 14, borderRadius: 7, borderWidth: 2.5, borderColor: stan.surface,
    backgroundColor: stan.accent },
  figures: { fontVariant: ['tabular-nums'] },
  networkOverline: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 2 },
  listHeader: { minHeight: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  matchIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.soft },
  rowDivider: { height: StyleSheet.hairlineWidth, marginLeft: 78, backgroundColor: stan.line },
  // A leaderboard row has its rank before the avatar: 16 + 24 + 12 + 48 + 12.
  boardDivider: { marginLeft: 112 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: 6, backgroundColor: stan.fieldLine },
  sheetHeader: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: stan.line },
  page: { flex: 1, backgroundColor: stan.surface },
  topBar: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: stan.line },
  topSide: { flexDirection: 'row', gap: 8 },
  chatBar: { backgroundColor: brand[500], borderBottomWidth: 0 },
  partner: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  partnerText: { flex: 1, minWidth: 0 },
  partnerName: { fontFamily: font.bold, fontSize: 17, lineHeight: 22, color: stan.onBrand },
  partnerHandle: { fontFamily: font.medium, fontSize: 13, lineHeight: 17, color: stan.onBrandSoft },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  // Without Liquid Glass, a white disc stands in.
  roundFrosted: { backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: stan.fieldLine,
    boxShadow: '0 1px 3px rgba(20, 38, 88, 0.1)' },
  roundPressed: { backgroundColor: stan.soft },
  badge: { position: 'absolute', top: -5, right: -5, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center', backgroundColor: stan.danger, borderWidth: 2, borderColor: '#fff' },
  badgeText: { color: '#fff', fontSize: 11, fontFamily: font.bold },
  grow: { flex: 1 },
  thread: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 16 },
  message: { gap: 6, marginBottom: 2 },
  runEnd: { marginBottom: 10 },
  stamp: { alignSelf: 'center', marginTop: 8, marginBottom: 4, fontSize: 12, fontFamily: font.medium, color: stan.faint },
  bubble: { maxWidth: '80%', borderRadius: 20, borderCurve: 'continuous', paddingHorizontal: 14, paddingVertical: 9 },
  bubbleText: { fontFamily: font.regular, fontSize: 16, lineHeight: 22, color: stan.ink },
  ownText: { color: '#fff' },
  // iOS rounds its cards with a continuous curve; a class can't ask for one.
  smooth: { borderCurve: 'continuous' },
  dimmed: { opacity: 0.5 },
  ownBubble: { alignSelf: 'flex-end', backgroundColor: stan.accent },
  theirBubble: { alignSelf: 'flex-start', backgroundColor: stan.soft },
  stanleyBubble: { alignSelf: 'flex-start', backgroundColor: stan.tint },
  ownTail: { borderBottomRightRadius: 6 },
  theirTail: { borderBottomLeftRadius: 6 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 8 },
  composerField: { flex: 1, minHeight: 40, maxHeight: 128, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, borderRadius: 20,
    borderCurve: 'continuous', fontFamily: font.regular, fontSize: 16, lineHeight: 20, color: stan.ink, backgroundColor: stan.surface,
    borderWidth: 1.5, borderColor: stan.fieldLine },
  // Send is the mint call to action, as Meet's suggest bar has it.
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.cta },
  sendIdle: { backgroundColor: stan.soft },
  closed: { paddingHorizontal: 20, paddingVertical: 12, textAlign: 'center', fontFamily: font.regular, fontSize: 14, color: stan.muted },
  hint: { fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: stan.muted, textAlign: 'center' },
  signed: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  faceSpace: { width: 28 },
  stanleyIntro: { alignItems: 'center', gap: 10, paddingHorizontal: 24, paddingTop: 12, paddingBottom: 24 },
  pill: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.accent },
  pressedDim: { opacity: 0.6 },
  // The first ring's edge lands 16 from the screen's, under the large title.
  rail: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 8, gap: 4 },
  railItem: { width: 76, alignItems: 'center', gap: 6 },
  // Every face sits in the same ring box, so fresh and seen line up; only fresh ones colour it.
  // On the purple band: faces ringed in white, as Stan rings faces on colour; a fresh video rings them in mint.
  ring: { width: 66, height: 66, borderRadius: 33, padding: 2, borderWidth: 3, borderColor: stan.onBrand, alignItems: 'center',
    justifyContent: 'center' },
  ringFresh: { borderColor: stan.cta },
  ringNew: { borderColor: 'rgba(255, 255, 255, 0.35)', borderStyle: 'dashed' },
  railNew: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255, 255, 255, 0.16)' },
  railLabel: { fontSize: 12, lineHeight: 15, fontFamily: font.semibold, color: stan.onBrand, maxWidth: 72 },
  feedTop: { gap: 14, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 4 },
  coffee: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingRight: 12, paddingVertical: 14 },
  coffeeText: { flex: 1, minWidth: 0, gap: 2 },
  coffeeTitle: { fontSize: 17, lineHeight: 22, fontFamily: font.bold, color: stan.ink },
  coffeeBody: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: stan.muted },
  sectionTitle: { paddingHorizontal: 16, paddingTop: 26, paddingBottom: 14 },
  fillingRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, paddingHorizontal: 4 },
  post: { gap: 12, paddingHorizontal: 16, paddingBottom: 26 },
  // Posts part with a hairline that stops short of the edges, as a list's does.
  postDivided: { paddingTop: 22, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stan.line },
  postInSheet: { paddingHorizontal: 0 },
  postHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  postWho: { fontSize: 15, lineHeight: 20, fontFamily: font.semibold, color: stan.ink },
  postWhen: { fontFamily: font.regular, color: stan.faint },
  postMeta: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: stan.muted },
  postCount: { fontSize: 12, fontFamily: font.semibold, color: stan.accent, fontVariant: ['tabular-nums'] },
  take: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  takeText: { fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: stan.muted },
  takeName: { fontFamily: font.semibold, color: stan.ink },
  more: { fontSize: 14, fontFamily: font.semibold, color: stan.accent },
  // Skeletons borrow the styles above; these are only what a bone needs that the real thing gets from its content.
  atEnd: { marginLeft: 'auto' },
  railPending: { flexDirection: 'row', overflow: 'hidden' },
  pendingHeading: { gap: 2 },
  pendingVideo: { gap: 10 },
  pendingCover: { aspectRatio: 4 / 5 },
  pendingStamp: { alignSelf: 'center', marginTop: 10, marginBottom: 12 },
  pendingIntro: { alignItems: 'center', gap: 4, paddingTop: 8, paddingBottom: 20 },
  pendingOwn: { alignSelf: 'flex-end', backgroundColor: stan.tintLine },
  pendingTheir: { alignSelf: 'flex-start' },
  pendingCards: { gap: 8 },
  pendingCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pendingCardText: { flex: 1, gap: 4 },
});

// Older iOS 26 betas lack the glass API, so check both before asking for Liquid Glass.
const liquid = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

// A group's leaderboard asked for from another tab, such as Meet after a meetup photo. The Groups tab opens it when it next shows.
let boardAsked: string | undefined;
const boardWatchers = new Set<() => void>();
const watchBoard = (run: () => void) => { boardWatchers.add(run); return () => { boardWatchers.delete(run); }; };
function askBoard(handle: string | undefined) {
  boardAsked = handle;
  boardWatchers.forEach(run => run());
}
export const showGroupBoard = (handle: string) => askBoard(handle);

type Activity = { group: CreatorGroup; post: CreatorPost };
type InboxMatch = Inbox['matches'][number];
type Conversation = { match: InboxMatch; last: RoundMessage | null; canMessage: boolean };
/** `actor` did `action`; `name` labels the avatar, and `handle` finds them on the globe. */
type Notice = { id: string; at: string; actor: string; action: string; body: string; name: string; avatar?: string | null;
  handle?: string; videoUrl?: string; open: () => void };
const seenKey = 'stan-connect:notifications-seen';
const partnerName = (match: InboxMatch) => match.partnerName ?? 'A creator';

function latestReel(group: CreatorGroup) {
  return group.latestReel === undefined
    ? group.posts.find(post => post.url.startsWith('https://www.instagram.com/reel/')) ?? null
    : group.latestReel;
}

/** Newest first: the latest Reel plus recent videos, without duplicates. */
function groupVideos(group: CreatorGroup) {
  const reel = latestReel(group);
  const videos = new Map([...(reel ? [reel] : []), ...group.posts].filter(post => post.video).map(post => [post.id, post]));
  return [...videos.values()].sort((first, second) => Date.parse(second.publishedAt) - Date.parse(first.publishedAt));
}

/** A new Inspo Group populates while its posts load and Stanley analyzes each video. */
function populating(group: CreatorGroup) {
  return group.mediaStatus === 'pending' || groupVideos(group).some(post => post.preview?.status === 'pending');
}

function populatingStatus(group: CreatorGroup) {
  if (group.mediaStatus === 'pending') return `Pulling @${group.handle}’s latest videos`;
  const videos = groupVideos(group);
  const done = videos.filter(post => post.preview?.status !== 'pending').length;
  return `Stanley is analyzing video ${Math.min(done + 1, videos.length)} of ${videos.length}`;
}

// How many cards at the top of a list land one after another; the rest are below the fold and just appear.
const LANDING = 4;

function unavailableVideos(group: CreatorGroup) {
  if (group.mediaStatus === 'unconfigured') return 'Instagram posts aren’t connected yet.';
  return group.mediaStatus === 'unavailable' ? 'Recent videos could not be loaded.' : `@${group.handle} hasn’t posted a public video lately.`;
}

function postedAt(value: string) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return 'Recently';
  const day = dayKey.format(time);
  const label = day === dayKey.format(Date.now()) ? 'Today'
    : day === dayKey.format(Date.now() - 86_400_000) ? 'Yesterday' : shortDate.format(time);
  return `${label} at ${clock.format(time)}`;
}

/** How long ago, as short as a glance needs: now, 5m, 2h, 3d, then the date. */
export function ago(value: string) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return '';
  const minutes = Math.floor((Date.now() - time) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 60 * 24 * 7) return `${Math.floor(minutes / (60 * 24))}d`;
  return shortDate.format(time);
}

/** The caption's first line, without trailing hashtags, is the activity title. */
function activityTitle({ group, post }: Activity) {
  const line = post.caption?.split('\n').find(text => text.trim())?.replace(/(?:\s*#[^\s#]+)+\s*$/, '').trim();
  return line || group.knownFor || `New video from @${group.handle}`;
}

function useInspo(active: boolean) {
  const read = useRead<CreatorFeed>(active ? '/feed' : null);
  const action = useAction();
  const [selected, setSelected] = useState<string>();
  // Whether the open group shows its leaderboard rather than its videos.
  const [board, setBoard] = useState(false);
  const [playing, setPlaying] = useState<string>();
  const refreshing = read.data?.followed.some(populating);

  useEffect(() => {
    if (!active || !refreshing) return;
    const timer = setInterval(read.refresh, 6000);
    return () => clearInterval(timer);
  }, [active, read.refresh, refreshing]);
  // Leaving the screen stops its video and closes its group sheet, and neither comes back on return.
  const [wasActive, setWasActive] = useState(active);
  if (wasActive !== active) {
    setWasActive(active);
    if (!active) { setPlaying(undefined); setSelected(undefined); }
  }

  const follow = (handle: string, following: boolean) =>
    action.mutate<CreatorFeed>('/feed/follow', 'PUT', { handle, following });
  const open = (handle: string, onBoard = false) => { setPlaying(undefined); setBoard(onBoard); setSelected(handle); };
  // A leaderboard asked for from elsewhere opens once this screen shows and has that group.
  const asked = useSyncExternalStore(watchBoard, () => boardAsked);
  const hasAsked = active && !!asked && !!read.data?.followed.some(group => group.handle === asked);
  useEffect(() => {
    if (!hasAsked) return;
    const timer = setTimeout(() => { askBoard(undefined); setPlaying(undefined); setBoard(true); setSelected(asked); }, 0);
    return () => clearTimeout(timer);
  }, [asked, hasAsked]);
  return { read, action, follow, selected, setSelected, open, board, setBoard, playing, setPlaying };
}

type Inspo = ReturnType<typeof useInspo>;

/** Keeps the newest message above the keyboard when it opens. */
function useLatestInView(list: RefObject<ComponentRef<typeof ScrollView> | null>) {
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => list.current?.scrollToEnd());
    return () => shown.remove();
  }, [list]);
}

/** People you're already messaging: introductions with a thread you can read, newest first. */
function useConversations(inbox: Inbox | undefined) {
  const { request } = useRuntime();
  const [conversations, setConversations] = useState<Conversation[]>();
  useEffect(() => {
    if (!inbox) return;
    let live = true;
    // ponytail: one request per introduction; add each match's last message to /inbox if inboxes grow.
    void Promise.all(inbox.matches.filter(match => match.status !== 'offered').map(match =>
      request<MessagePage>(`/matches/${match.id}/messages?limit=1`).then(
        page => ({ match, last: page.messages.at(-1) ?? null, canMessage: page.canMessage }), () => null)))
      .then(found => {
        if (!live) return;
        const at = (item: Conversation) => Date.parse(item.last?.createdAt ?? item.match.createdAt);
        setConversations(found.filter((item): item is Conversation => Boolean(item && (item.last || item.canMessage)))
          .sort((first, second) => at(second) - at(first)));
      });
    return () => { live = false; };
  }, [inbox, request]);
  return conversations;
}

function feedActivities(feed: CreatorFeed | undefined): Activity[] {
  return (feed?.followed ?? []).flatMap(group => groupVideos(group).map(post => ({ group, post })))
    .sort((first, second) => Date.parse(second.post.publishedAt) - Date.parse(first.post.publishedAt));
}

const newestNotice = (first: Notice, second: Notice) => Date.parse(second.at) - Date.parse(first.at);

function introNotices(inbox: Inbox | undefined, navigate: (path: string) => void): Notice[] {
  return (inbox?.matches ?? []).filter(match => match.status === 'offered').map(match => ({
    id: `intro:${match.id}`, at: match.createdAt, name: partnerName(match), actor: partnerName(match),
    action: 'was introduced to you', body: 'Respond to meet for coffee.', open: () => navigate(`/matches/${match.id}`),
  }));
}

function videoNotices(inspo: Inspo): Notice[] {
  return feedActivities(inspo.read.data).slice(0, 20).map(activity => ({
    id: `video:${activity.group.handle}:${activity.post.id}`, at: activity.post.publishedAt,
    name: activity.group.handle, avatar: activity.group.avatar, handle: activity.group.handle,
    actor: `@${activity.group.handle}`, action: 'posted a new video', body: activityTitle(activity),
    open: () => inspo.open(activity.group.handle),
  }));
}

/** Recent introductions, messages from matches and Inspo Group videos, newest first. */
function useNotices(me: Me, active: boolean, inspo: Inspo) {
  const { navigate } = useRuntime();
  const inbox = useRead<Inbox>(active ? '/inbox' : null);
  const linked = useRead<ContactEdges>(active ? '/me/contacts' : null);
  const conversations = useConversations(inbox.data);
  const notices: Notice[] = [
    ...introNotices(inbox.data, navigate),
    ...(linked.data?.contacts ?? []).flatMap(contact => contact.status === 'failed' && contact.finishedAt ? [{
      id: `contact:${contact.id}`, at: contact.finishedAt, name: 'Stanley', actor: 'Stanley', action: `couldn’t find ${contact.name}`,
      body: 'He searched more than once and found no public profile he could confirm.', open: () => navigate('/web'),
    }] : []),
    ...(conversations ?? []).flatMap(conversation => {
      const last = conversation.last;
      return last && last.authorId !== me.userId ? [{
        id: `message:${last.id}`, at: last.createdAt, name: partnerName(conversation.match),
        actor: partnerName(conversation.match), action: 'sent you a message', body: last.text,
        open: () => navigate(`/feed/messages/${conversation.match.id}`),
      }] : [];
    }),
    ...videoNotices(inspo),
  ].sort(newestNotice).slice(0, 30);
  return { notices, loading: !inbox.data || !inspo.read.data, error: inbox.error ?? inspo.read.error,
    refresh: () => { inbox.refresh(); inspo.read.refresh(); } };
}

type GroupPost = GroupLeaderboard['posts'][number] & { handle: string };
type GroupBoardRead = { handle: string; board: GroupLeaderboard };

/** This week's board in each of your Inspo Groups: who's ahead, and what members posted. */
function useGroupBoards(feed: CreatorFeed | undefined, enabled: boolean) {
  const { request } = useRuntime();
  const [boards, setBoards] = useState<GroupBoardRead[]>([]);
  // ponytail: one request per group, for the first six groups; add a /feed/network endpoint if people join more.
  const handles = enabled ? (feed?.followed ?? []).slice(0, 6).map(group => group.handle).join(',') : '';
  useEffect(() => {
    if (!handles) return;
    let live = true;
    void Promise.all(handles.split(',').map(handle =>
      request<GroupLeaderboard>(`/feed/leaderboard?handle=${encodeURIComponent(handle)}`).then(board => [{ handle, board }], () => [])))
      .then(found => { if (live) setBoards(found.flat()); });
    return () => { live = false; };
  }, [handles, request]);
  return boards;
}

/** What other members posted in your Inspo Groups, and your own meetup photos: a meetup is news for both of you. */
function groupPosts(boards: GroupBoardRead[]): GroupPost[] {
  return boards.flatMap(({ handle, board }) => board.posts.filter(post => post.userId !== board.me || post.photo).map(post => ({ ...post, handle })));
}

/** Whether a time falls in the last seven days. */
function withinWeek(at: string) {
  return Date.now() - Date.parse(at) < 7 * 24 * 60 * 60 * 1000;
}

/** Under the globe: what people across your network are doing, newest first. Items whose person is on the globe fly to them. */
export function NetworkFeed({ me, active, people, onFocus, onFly, view, scroll }: {
  me: Me; active: boolean; people: WebPerson[]; onFocus: (person: WebPerson, videoUrl?: string) => void;
  onFly: (place: LngLat | null) => void; view: LngLat | null; scroll: StageScroll;
}) {
  const { navigate } = useRuntime();
  const { bottom } = useMapInsets();
  const canFollow = me.membership?.status === 'admitted';
  const canReadGroups = canFollow || Boolean(me.curator);
  const inspo = useInspo(active && canReadGroups);
  const inbox = useRead<Inbox>(active && canReadGroups ? '/inbox' : null);
  const network = useRead<NetworkActivityFeed>(active ? '/me/network-activity' : null);
  const { data, error, refresh } = network;
  useEffect(() => {
    if (!active || !data || data.status === 'unconfigured') return;
    const timer = setInterval(() => { if (pageVisible()) refresh(); }, data.status === 'pending' ? 4000 : 60_000);
    return () => clearInterval(timer);
  }, [active, data, refresh]);
  const posts = groupPosts(useGroupBoards(inspo.read.data, active && canFollow));
  const networkVideos: Notice[] = (data?.videos ?? []).map(video => ({
    id: `video:${video.handle}:${video.id}`, at: video.publishedAt, name: video.handle, avatar: video.avatar, handle: video.handle,
    actor: `@${video.handle}`, action: 'posted a new video', body: video.caption ?? '', videoUrl: video.url,
    open: () => void Linking.openURL(video.url).catch(() => {}),
  }));
  const networkIds = new Set(networkVideos.map(video => video.id));
  const items: Notice[] = [
    ...introNotices(inbox.data, navigate),
    ...networkVideos,
    ...videoNotices(inspo).filter(video => !networkIds.has(video.id)),
    ...posts.map(post => ({ id: `post:${post.id}`, at: post.createdAt, name: post.name, actor: post.name,
      action: `posted in @${post.handle}`, body: post.text, open: () => inspo.open(post.handle) })),
  ].sort(newestNotice).slice(0, 40);
  const loading = (!data && !error) || data?.status === 'pending'
    || (canReadGroups && !inspo.read.data && !inspo.read.error);
  const refreshFeed = () => { refresh(); inspo.read.refresh(); inbox.refresh(); };
  const pull = usePullRefresh(data ?? error, refreshFeed);

  return <>
    <StageList stage={scroll} refreshControl={pull} bottom={bottom + 16}>
      <View style={styles.listHeader}>
        <Text style={type.section} accessibilityRole="header">Your network</Text>
      </View>
      <NetworkPulse people={people} fresh={items.filter(item => withinWeek(item.at)).length} view={view} onFly={onFly} />
      {/* Until the network's people arrive, their tiles and places hold their room, so the list under them doesn't drop. */}
      {loading && !items.length && !people.some(person => person.kind !== 'you') && <NetworkPulsePending />}
      {items.length > 0 && <Text style={[type.overline, styles.networkOverline]}>Latest</Text>}
      {!items.length ? loading ? <RowsPending heading="overline" />
        : error || inspo.read.error ? <View className="px-4"><ReadError error={error ?? inspo.read.error} retry={refreshFeed} /></View>
        : <Typography color="muted" className="px-4 py-2">
          Nothing yet. New videos, group posts and introductions from across your network show up here.
        </Typography>
        : items.map((notice, index) => {
          const person = findPerson(people, { handle: notice.handle, name: notice.name });
          return <Row key={notice.id} separated={index > 0} name={notice.name} avatar={notice.avatar} detail={notice.body}
            meta={ago(notice.at)} pin={!!person} label={`${notice.actor} ${notice.action}. ${notice.body}`}
            hint={person ? 'Shows them on the globe' : undefined} onPress={person ? () => onFocus(person, notice.videoUrl) : notice.open}
            title={<><Text style={styles.rowStrong}>{notice.actor}</Text> {notice.action}</>} />;
        })}
    </StageList>
    <SelectedGroup inspo={inspo} canFollow={canFollow} />
  </>;
}

export function HomePage({ me, active }: { me: Me; active: boolean }) {
  const { navigate } = useRuntime();
  const inspo = useInspo(active);
  const { read } = inspo;
  const notices = useNotices(me, active, inspo);
  const [seen, setSeen] = useState<number>();
  useEffect(() => {
    if (active) AsyncStorage.getItem(seenKey).then(value => setSeen(Number(value) || 0), () => setSeen(0));
  }, [active]);
  const unread = seen === undefined ? 0 : notices.notices.filter(notice => Date.parse(notice.at) > seen).length;
  const activities = feedActivities(read.data);
  const canFollow = me.membership?.status === 'admitted';
  const boards = useGroupBoards(read.data, active && canFollow);
  // Videos and members' posts in one stream, newest first, so the Feed is more than a column of covers.
  const stream: ({ at: string } & ({ activity: Activity } | { post: GroupPost }))[] = [
    ...activities.map(activity => ({ at: activity.post.publishedAt, activity })),
    ...groupPosts(boards).map(post => ({ at: post.createdAt, post })),
  ].sort((first, second) => Date.parse(second.at) - Date.parse(first.at));
  // Your place in your home group's week, or the first group where you have one.
  const standing = boards.find(item => item.handle === read.data?.homeGroup) ?? boards.find(item => rankOf(item.board) <= item.board.entries.length);
  const filling = read.data?.followed.filter(populating) ?? [];
  const pull = usePullRefresh(read.data ?? read.error, () => { read.refresh(); notices.refresh(); });
  const openProfile = useProfile();

  return <>
    <TabPage title="Feed" refreshControl={pull}
      // The groups you follow, as faces on the purple band: the first thing a feed of people should show.
      hero={read.data && read.data.followed.length > 0 ? <GroupRail groups={read.data.followed} canFollow={canFollow}
        onOpen={handle => inspo.open(handle)} onNew={() => navigate('/feed/new-group')} />
        : !read.data && !read.error ? <RailPending /> : undefined}
      left={[{ symbol: 'plus', icon: Plus, label: 'New Inspo Group', disabled: !canFollow, onPress: () => navigate('/feed/new-group') }]}
      right={[
        { symbol: 'magnifyingglass', icon: Search, label: 'Search Inspo Groups', onPress: () => navigate('/feed/search') },
        { symbol: 'bubble.left.and.bubble.right', icon: MessagesSquare, label: 'Messages', onPress: () => navigate('/feed/messages') },
        { symbol: 'bell', icon: Bell, label: unread ? `Notifications, ${unread} new` : 'Notifications',
          badge: unread > 9 ? '9+' : unread > 0 ? String(unread) : undefined, onPress: () => navigate('/feed/notifications') },
      ]}>
      <View style={styles.feedTop}>
        {!!me.instagramHandle && <StanleyButton />}
        {canFollow && <CoffeeCard onFind={() => navigate('/rounds')} />}
        {standing && <StandingCard handle={standing.handle} board={standing.board} onOpen={() => inspo.open(standing.handle, true)} />}
      </View>
      {!!read.error && <View className="px-4"><ReadError error={read.error} retry={read.refresh} /></View>}
      {!read.error && !read.data && <FeedPending />}
      {filling.length > 0 && <View className="gap-1 px-4 pt-4">
        <StanleyThinking label={filling.length === 1 ? 'Populating your Inspo Group' : `Populating ${filling.length} Inspo Groups`} />
        {filling.map(group => <Pressable key={group.handle} accessibilityRole="button" accessibilityHint="Opens Inspo Group"
          onPress={() => inspo.open(group.handle)} unstable_pressDelay={130}
          style={({ pressed }) => [styles.fillingRow, pressed && styles.rowPressed]}>
          <CreatorAvatar group={group} size={40} />
          <View className="min-w-0 flex-1" style={{ gap: 2 }}>
            <Typography weight="semibold" numberOfLines={1}>@{group.handle}</Typography>
            <Typography type="body-sm" color="muted" numberOfLines={1}>{populatingStatus(group)}…</Typography>
          </View>
        </Pressable>)}
      </View>}
      {read.data && (read.data.followed.length === 0 ? <Empty icon={UsersRound} title="No Inspo Groups yet"
        description={canFollow ? 'Join a creator’s Inspo Group to see their new videos here.' : undefined}>
        {canFollow && <LinkButton to="/feed/new-group">Join an Inspo Group</LinkButton>}
      </Empty> : activities.length === 0 && filling.length === 0 ? <Empty icon={Clapperboard} title="No new videos yet"
        description="When creators in your Inspo Groups post a video, it shows up here." />
        : <View style={styles.sectionTitle}><SectionHeader eyebrow="New this week" title="Latest from your groups" /></View>)}
      {/* The first cards land one after another, as Stan's cards do; the tab stays mounted, so this is once a session
          and again only for a new post. Reduce Motion keeps the fade. */}
      {stream.map((item, index) => 'activity' in item
        ? <Animated.View key={`${item.activity.group.handle}:${item.activity.post.id}`} entering={index < LANDING ? landInAfter(index * 70) : undefined}>
          <ActivityCard first={index === 0} activity={item.activity} inspo={inspo} onOpenGroup={() => inspo.open(item.activity.group.handle)} />
        </Animated.View>
        : <Animated.View key={`post:${item.post.id}`} entering={index < LANDING ? landInAfter(index * 70) : undefined}
          style={[styles.post, index > 0 && styles.postDivided]}>
          <PostCard name={item.post.name} handle={item.post.handle} text={item.post.text} xp={item.post.xp} when={ago(item.post.createdAt)}
            photo={photoAddress(item.post.photo)} authorHandle={item.post.authorHandle}
            onOpen={() => inspo.open(item.post.handle, true)}
            onPerson={event => openProfile(memberProfile(item.post, me.userId), event?.nativeEvent)} />
        </Animated.View>)}
      {stream.length > 0 && <CaughtUp onFind={canFollow ? () => navigate('/feed/search') : undefined} />}
    </TabPage>
    <SelectedGroup inspo={inspo} canFollow={canFollow} />
  </>;
}

/** A tab's own title: the system's large title in the brand face, which shrinks into the bar on scroll. */
/** Your Inspo Groups as a row of faces on the purple band, ringed in white; a mint ring means a video in the last two days. */
function GroupRail({ groups, canFollow, onOpen, onNew }: {
  groups: CreatorGroup[]; canFollow: boolean; onOpen: (handle: string) => void; onNew: () => void;
}) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}
    accessibilityLabel="Your Inspo Groups">
    {groups.map(group => {
      const fresh = postedRecently(groupVideos(group)[0]);
      return <Pressable key={group.handle} accessibilityRole="button" onPress={() => onOpen(group.handle)}
        accessibilityLabel={`@${group.handle}${fresh ? ', new video' : ''}`} accessibilityHint="Opens Inspo Group"
        style={({ pressed }) => [styles.railItem, pressed && styles.pressedDim]}>
        <View style={[styles.ring, fresh && styles.ringFresh]}><CreatorAvatar group={group} size={56} /></View>
        <Text style={styles.railLabel} numberOfLines={1}>{group.handle}</Text>
      </Pressable>;
    })}
    {canFollow && <Pressable accessibilityRole="button" accessibilityLabel="New Inspo Group" onPress={onNew}
      style={({ pressed }) => [styles.railItem, pressed && styles.pressedDim]}>
      <View style={[styles.ring, styles.ringNew]}><View style={styles.railNew}><Plus size={24} color={stan.onBrand} weight="bold" aria-hidden /></View></View>
      <Text style={styles.railLabel} numberOfLines={1}>New group</Text>
    </Pressable>}
  </ScrollView>;
}

/** The week's one ask: meet a creator for coffee. Stan's glossy cup in a bubble, and the mint pill. */
function CoffeeCard({ onFind }: { onFind: () => void }) {
  return <StanCard style={styles.coffee}>
    <BubbleBadge size={56} tone="gold" tilt={-6}><StanArt name="coffee" size={34} /></BubbleBadge>
    <View style={styles.coffeeText}>
      <Text style={styles.coffeeTitle}>Coffee this week</Text>
      <Text style={styles.coffeeBody}>Meet a creator from your circle.</Text>
    </View>
    <StanButton label="Find a match" size="sm" arrow={false} inline onPress={onFind} />
  </StanCard>;
}

/** Screens pushed inside the Home tab: /feed/notifications, /feed/messages[/:matchId], /feed/search, /feed/new-group. */
export function HomeScreen({ me, active, page }: { me: Me; active: boolean; page: string }) {
  const [first, second, third] = page.split('/');
  if (first === 'notifications' && !second) return <NotificationsScreen me={me} active={active} />;
  if (first === 'messages' && !second) return <MessagesScreen me={me} active={active} />;
  if (first === 'messages' && second && /^[0-9a-f-]{36}$/i.test(second) && !third) return <ChatScreen key={second} me={me} matchId={second} />;
  if (first === 'search' && !second) return <SearchScreen me={me} active={active} />;
  if (first === 'new-group' && !second) return <NewGroupScreen active={active} />;
  if (first === 'stanley' && !second) return <StanleyScreen me={me} active={active} />;
  return <Pushed title="Not found"><NotFound /></Pushed>;
}

/** One row of any list: who it is, what happened and when. A press tints the row instead of fading it. */
function Row({ name, avatar, title, detail, meta, accent, unread, pin, separated, label, hint, testID, onPress }: {
  name: string; avatar?: string | null; title: ReactNode; detail?: string; meta?: string; accent?: boolean; unread?: boolean;
  /** Marks a row that opens on the globe. */
  pin?: boolean; separated?: boolean; label?: string; hint?: string; testID?: string; onPress?: () => void;
}) {
  return <>
    {separated && <View style={styles.rowDivider} />}
    {/* Like a table row, it waits a moment before tinting, so a scroll that starts on it doesn't flash it. */}
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={unread && label ? `Unread. ${label}` : label}
      accessibilityHint={hint} testID={testID} disabled={!onPress} onPress={onPress} unstable_pressDelay={130}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      <View>
        <CreatorAvatar group={{ handle: name, avatar }} size={50} />
        {unread && <View style={styles.unread} />}
      </View>
      <View style={styles.rowText}>
        <View style={styles.rowTop}>
          <Text numberOfLines={2} lineBreakStrategyIOS="push-out" style={styles.rowTitle}>{title}</Text>
          <View style={styles.rowMeta}>
            {pin && <MapPin size={13} color={stan.faint} aria-hidden />}
            {!!meta && <Text style={styles.rowWhen}>{meta}</Text>}
          </View>
        </View>
        {!!detail && <Text numberOfLines={2} lineBreakStrategyIOS="push-out" style={[styles.rowDetail, accent && styles.rowAccent]}>{detail}</Text>}
      </View>
    </Pressable>
  </>;
}

/** The surface a list of rows sits on. */
/** Rows run edge to edge on the page, parted by hairlines that start where the text does. */
function List({ children }: { children: ReactNode }) {
  return <View role="list">{children}</View>;
}

const pendingRows = [[58, 82], [44, 64], [66, 74], [50, 90], [62, 58]] as const;

/** A list of rows while it loads: each row's face, its line and the line under it, parted as the rows will be. */
function RowsPending({ rows = 5, heading, divided = false }: {
  rows?: number;
  /** The title the list will open with. */
  heading?: 'section' | 'overline';
  /** The list follows something, so its first row is parted from it too. */
  divided?: boolean;
}) {
  return <Pending>
    {heading === 'section' && <View style={styles.listSection}><Bone width={64} height={16} line={25} /></View>}
    {heading === 'overline' && <View style={styles.networkOverline}><Bone width={48} height={9} line={14} /></View>}
    {pendingRows.slice(0, rows).map(([title, detail], index) => <View key={title}>
      {(index > 0 || divided) && <View style={styles.rowDivider} />}
      <View style={styles.row}>
        <Bone size={50} />
        <View style={styles.rowText}>
          <View style={styles.rowTop}>
            <Bone width={`${title}%`} height={13} line={21} />
            <Bone width={22} height={11} line={21} style={styles.atEnd} />
          </View>
          <Bone width={`${detail}%`} height={12} line={20} />
        </View>
      </View>
    </View>)}
  </Pending>;
}

/** Your groups' rail while the feed loads, on the purple band: the rings and the names under them. */
function RailPending() {
  return <Pending style={[styles.rail, styles.railPending]}>
    {[44, 54, 38, 50, 42].map(width => <View key={width} style={styles.railItem}>
      <Bone size={66} onBrand />
      <Bone width={width} height={10} line={15} onBrand />
    </View>)}
  </Pending>;
}

/** The feed while it loads: the section's heading, then videos as they will sit: who posted, the cover and Stanley's read. */
function FeedPending() {
  return <Pending>
    <View style={[styles.sectionTitle, styles.pendingHeading]}>
      <Bone width={104} height={11} line={18} />
      <Bone width={236} height={17} line={25} />
    </View>
    {[0, 1].map(index => <View key={index} style={[styles.post, index > 0 && styles.postDivided]}>
      <View style={styles.postHead}>
        <Bone size={40} />
        <View style={styles.grow}>
          <Bone width="44%" height={12} line={20} />
          <Bone width="62%" height={11} line={18} />
        </View>
      </View>
      <View style={styles.pendingVideo}>
        <Bone width="100%" height="auto" radius={22} style={styles.pendingCover} />
        <View style={styles.take}>
          <Bone size={26} />
          <View style={styles.grow}><Bone width="94%" height={12} line={21} /><Bone width="68%" height={12} line={21} /></View>
        </View>
        <Bone width={136} height={11} line={24} />
      </View>
    </View>)}
  </Pending>;
}

/** The grid of groups while it loads: each tile's cover, turned as it will be, over its handle and what they're known for. */
function TilesPending({ width }: { width: number }) {
  return <Pending style={styles.grid}>
    {[[58, 86], [70, 64], [48, 78], [64, 90]].map(([handle, known], index) => <View key={handle} style={[styles.tile, { width }]}>
      <Bone height="auto" style={[styles.tileCover, { transform: [{ rotate: `${index % 2 ? 1.5 : -1.5}deg` }] }]} />
      <Bone width={`${handle}%`} height={12} line={20} />
      <Bone width={`${known}%`} height={11} line={18} />
    </View>)}
  </Pending>;
}

const pendingBubbles = [[false, 58], [false, 40], [true, 52], [false, 68], [true, 34], [true, 46]] as const;

/** A conversation while it loads: bubbles on either side, in the runs messages come in. `intro` opens it as a Meet chat does. */
export function ThreadPending({ intro = false }: { intro?: boolean }) {
  return <Pending>
    {intro ? <View style={styles.pendingIntro}><Bone width={150} height={16} line={25} /><Bone width={230} height={12} line={21} /></View>
      : <Bone width={96} height={10} style={styles.pendingStamp} />}
    {pendingBubbles.map(([own, width], index) => {
      const last = pendingBubbles[index + 1]?.[0] !== own;
      return <View key={index} style={[styles.message, last && styles.runEnd]}>
        <Bone width={`${width}%`} height={40} radius={20}
          style={[own ? styles.pendingOwn : styles.pendingTheir, last && (own ? styles.ownTail : styles.theirTail)]} />
      </View>;
    })}
  </Pending>;
}

function Pushed({ title, padded = true, children }: { title: string; padded?: boolean; children: ReactNode }) {
  return <>
    <Stack.Screen options={{ title }} />
    <ScrollView style={styles.page} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
      contentContainerClassName={padded ? 'mx-auto w-full max-w-2xl gap-4 px-5 pb-8 pt-4' : 'pb-8 pt-2'}>
      {children}
    </ScrollView>
  </>;
}

/**
 * A round glass button for a bar we draw ourselves (a chat, the Profile stage), so it matches the system's glass back and
 * toolbar buttons on every other bar. On a surface of our own, use the kit's RoundButton.
 */
export function RoundButton({ label, icon: Icon, onPress, disabled, children }: {
  label: string; icon: Glyph; onPress: () => void; disabled?: boolean; children?: ReactNode;
}) {
  // The badge sits outside the glass, which clips to its circle. Fading the glass itself would break the effect, so only the icon dims.
  return <View>
    <GlassView glassEffectStyle="regular" colorScheme="light" isInteractive={!disabled} style={[styles.round, !liquid && styles.roundFrosted]}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled}
        onPress={onPress} style={({ pressed }) => [styles.round, pressed && !liquid && styles.roundPressed, disabled && { opacity: 0.4 }]}>
        <Icon size={21} color={stan.ink} aria-hidden />
      </Pressable>
    </GlassView>
    {children}
  </View>;
}

function JoinGroup({ inspo, onJoined }: { inspo: Inspo; onJoined: (handle: string) => void }) {
  const { action, follow } = inspo;
  return <>
    <Form onSubmit={async (values, _, reset) => {
      const handle = stringValue(values, 'handle');
      if (await follow(handle, true)) {
        reset();
        onJoined(handle.replace(/^@/, ''));
      }
    }}>
      <Field label="Creator’s Instagram handle"><Input name="handle" placeholder="@creator" required maxLength={100} autoCapitalize="none" /></Field>
      <Button type="submit" disabled={action.busy}>Join Inspo Group</Button>
    </Form>
    <DiscoverList inspo={inspo} onJoined={onJoined} />
  </>;
}

/** Inspo Groups other members follow, each a tap from joining. */
function DiscoverList({ inspo, onJoined }: { inspo: Inspo; onJoined: (handle: string) => void }) {
  const { read, action, follow } = inspo;
  const openProfile = useProfile();
  if (!read.data?.discover.length) return null;
  const join = async (handle: string) => { if (await follow(handle, true)) onJoined(handle); };
  return <View style={styles.discover}>
    <SectionHeader eyebrow="Find more inspo" title="Other Inspo Groups" />
    <StanCard style={styles.discoverCard}><View role="list">
    {read.data.discover.map((handle, index) => <View key={handle}>
      {index > 0 && <View style={[styles.rowDivider, styles.discoverDivider]} />}
      <View style={styles.discoverRow}>
        <Press label={`@${handle}`} hint="Opens their profile" sink={0.97} style={styles.discoverWho}
          onPress={event => openProfile({ key: `creator:${handle}`, kind: 'creator', name: `@${handle}`, handle,
            tie: 'An Inspo Group you could join', action: { label: 'Join their Inspo Group', onPress: () => void join(handle) } },
          event.nativeEvent)}>
          <PersonAvatar name={handle} handle={handle} size={40} />
          <Text numberOfLines={1} style={[styles.rowTitle, styles.rowStrong]}>@{handle}</Text>
        </Press>
        <StanButton label="Join" tone="soft" size="sm" inline accessibilityLabel={`Join @${handle}`} disabled={action.busy} onPress={() => void join(handle)} />
      </View>
    </View>)}
    </View></StanCard>
  </View>;
}

function NewGroupScreen({ active }: { active: boolean }) {
  const { navigate } = useRuntime();
  const inspo = useInspo(active);
  return <Pushed title="New Inspo Group">
    <View style={styles.newHero}>
      <BubbleBadge size={84} tilt={-6}><Text style={styles.newAt}>@</Text></BubbleBadge>
      <Text style={[type.title, styles.center]}>{emphasise('Follow a *creator*')}</Text>
      <Text style={[styles.hint, styles.newBody]}>Each group follows one creator. Stanley pulls their latest videos into your Home feed.</Text>
    </View>
    <JoinGroup inspo={inspo} onJoined={() => { if (router.canGoBack()) router.back(); else navigate('/feed', true); }} />
    <Feedback busy={inspo.action.busy} error={inspo.action.error} />
  </Pushed>;
}

function SearchScreen({ me, active }: { me: Me; active: boolean }) {
  const inspo = useInspo(active);
  const [query, setQuery] = useState('');
  const canFollow = me.membership?.status === 'admitted';
  const groups = inspo.read.data?.followed ?? [];
  const term = query.trim().replace(/^@/, '').toLowerCase();
  const results = groups.filter(group => group.handle.toLowerCase().includes(term) || group.knownFor?.toLowerCase().includes(term));
  return <>
    <Pushed title="Search" padded={false}>
      {/* The search field iOS draws: a magnifier in a soft capsule. */}
      <View style={styles.searchField}>
        <Search size={18} color={stan.faint} aria-hidden />
        <TextInput value={query} onChangeText={setQuery} placeholder="Search your Inspo Groups" placeholderTextColor={stan.faint}
          autoCapitalize="none" autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" autoFocus
          accessibilityLabel="Search your Inspo Groups" style={styles.searchInput}
          onSubmitEditing={() => { if (results[0]) inspo.open(results[0].handle); }} />
      </View>
      {!!inspo.read.error && <View className="px-5"><ReadError error={inspo.read.error} retry={inspo.read.refresh} /></View>}
      {!inspo.read.error && !inspo.read.data ? <RowsPending /> : groups.length === 0 ? <Empty icon={UsersRound} title="No Inspo Groups yet"
        description="Join a creator’s Inspo Group, then search it here.">
        {canFollow && <LinkButton to="/feed/new-group">Join an Inspo Group</LinkButton>}
      </Empty> : results.length === 0 ? <Text style={[styles.hint, styles.noMatch]}>No Inspo Groups match “{query.trim()}”.</Text>
        : <List>
          {results.map((group, index) => <GroupRow key={group.handle} group={group} home={inspo.read.data?.homeGroup === group.handle}
            separated={index > 0} onOpen={() => inspo.open(group.handle)} />)}
        </List>}
    </Pushed>
    <SelectedGroup inspo={inspo} canFollow={canFollow} />
  </>;
}

function MessagesScreen({ me, active }: { me: Me; active: boolean }) {
  const { navigate } = useRuntime();
  const inbox = useRead<Inbox>(active ? '/inbox' : null);
  const conversations = useConversations(inbox.data);
  // Everyone you both want to meet has a chat of their own, in Meet.
  const meeting = useRead<Meet>(active && me.membership?.status === 'admitted' ? '/meet' : null).data?.matches ?? [];
  return <Pushed title="Messages" padded={false}>
    {/* Stanley is always here, pinned above the people. */}
    <View style={styles.pinned}><StanleyButton /></View>
    {meeting.length > 0 && <List>{meeting.map((match, index) => <Row key={match.userId} separated={index > 0} name={match.name}
      title={<Text style={styles.rowStrong}>{match.name}</Text>} accent hint="Opens chat"
      detail={match.plan?.status === 'planned' && match.plan.place ? `Meeting at ${match.plan.place.name}` : 'You both want to meet'}
      onPress={() => navigate(`/meet/chat/${match.userId}`)} />)}</List>}
    {inbox.error ? <View className="px-5"><ReadError error={inbox.error} retry={inbox.refresh} /></View>
      : !conversations ? <RowsPending rows={3} divided /> : !conversations.length ? meeting.length > 0 ? null : <Empty icon={MessagesSquare}
        title="No conversations yet" description="When you accept an introduction, you can message that creator here." />
      : <List>{conversations.map(({ match, last }) => <Row key={match.id} separated name={partnerName(match)}
        title={<Text style={styles.rowStrong}>{partnerName(match)}</Text>} meta={last ? ago(last.createdAt) : undefined}
        detail={last ? `${last.authorId === me.userId ? 'You: ' : ''}${last.text}` : 'Say hello'}
        hint="Opens chat" onPress={() => navigate(`/feed/messages/${match.id}`)} />)}</List>}
  </Pushed>;
}

/**
 * A conversation: the thread fills the screen and the composer rides the keyboard, resting on the tab bar when it's down.
 * The keyboard's own height drives it, so nothing has to measure where the screen starts.
 */
export function Thread({ label, list, composer, children }: {
  label: string; list: RefObject<ComponentRef<typeof ScrollView> | null>; composer: ReactNode; children: ReactNode;
}) {
  const keyboardHeight = useKeyboardHeight();
  const { bottom } = useSafeAreaInsets();
  const dock = useAnimatedStyle(() => ({ paddingBottom: Math.max(keyboardHeight.value, bottom) }));
  useLatestInView(list);
  return <Animated.View style={[styles.grow, dock]}>
    <ScrollView ref={list} style={styles.grow} contentContainerStyle={styles.thread} keyboardDismissMode="interactive"
      contentInsetAdjustmentBehavior="automatic" accessibilityLabel={label}
      onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}>
      {children}
    </ScrollView>
    {composer}
  </Animated.View>;
}

/** A capsule field and a send button that lights up once there is something to send. */
export function Composer({ value, onChange, placeholder, busy, onSend }: {
  value: string; onChange: (text: string) => void; placeholder: string; busy: boolean; onSend: () => void;
}) {
  const ready = !busy && !!value.trim();
  return <View style={styles.composer}>
    <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={stan.faint} maxLength={1000}
      multiline accessibilityLabel="Message" style={styles.composerField} />
    <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel="Send"
      isDisabled={!ready} onPress={onSend} style={[styles.send, !ready && styles.sendIdle]}>
      <ArrowUp size={20} color={ready ? stan.ctaInk : stan.faint} aria-hidden />
    </PressableFeedback>
  </View>;
}

/** One message. Runs from the same person sit close, and only the last of a run gets the tucked corner. */
export function Bubble({ own, text, tone = 'person', last, label }: { own: boolean; text: string; tone?: 'person' | 'stanley'; last: boolean; label: string }) {
  return <View accessible accessibilityLabel={label} style={[styles.bubble, own ? styles.ownBubble : tone === 'stanley' ? styles.stanleyBubble : styles.theirBubble,
    last && (own ? styles.ownTail : styles.theirTail)]}>
    <Text style={[styles.bubbleText, own && styles.ownText]}>{text}</Text>
  </View>;
}

/** A chat's bar, on Stan's purple: the way back, and the person, who opens their card. */
export function ChatBar({ name, handle, avatar, onBack, onProfile }: {
  name: string; handle?: string | null; avatar?: string | null; onBack: () => void; onProfile?: (event: GestureResponderEvent) => void;
}) {
  return <SafeAreaView style={[styles.topBar, styles.chatBar]} edges={['top']}>
    <RoundButton label="Go back" icon={ChevronLeft} onPress={onBack} />
    <Press style={styles.partner} sink={0.98} label={`${name}, open profile`} disabled={!onProfile} onPress={onProfile}>
      <PersonAvatar name={name} uri={avatar} handle={handle} size={40} ring={stan.onBrand} />
      <View style={styles.partnerText}>
        <Text accessibilityRole="header" numberOfLines={1} style={styles.partnerName}>{name}</Text>
        {!!handle && <Text numberOfLines={1} style={styles.partnerHandle}>@{handle}</Text>}
      </View>
    </Press>
  </SafeAreaView>;
}


function ChatScreen({ me, matchId }: { me: Me; matchId: string }) {
  const { navigate } = useRuntime();
  const profile = useRead<MessagePartner>(`/matches/${matchId}/partner`);
  const inbox = useRead<Inbox>(profile.error ? '/inbox' : null);
  const match = inbox.data?.matches.find(item => item.id === matchId);
  const name = profile.data?.name ?? match?.partnerName ?? 'A creator';
  const title = profile.data || match ? name : 'Messages';
  const openProfile = useProfile();
  // The server reports whether this thread accepts new messages.
  const { messages, error, loaded, canSend, retry, send, action } = useMatchMessages(matchId, true);
  const [draft, setDraft] = useState('');
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const submit = async () => {
    const text = draft.trim();
    if (text && await send(text)) setDraft(current => current.trim() === text ? '' : current);
  };
  return <View style={[styles.grow, styles.page]}>
    <Stack.Screen options={{ title, headerShown: false, statusBarStyle: 'light' }} />
    {/* Stan's purple bar, as every other pushed page has it; the person in it opens their card. */}
    <SafeAreaView style={[styles.topBar, styles.chatBar]} edges={['top']}>
      <RoundButton label="Go back" icon={ChevronLeft}
        onPress={() => { if (router.canGoBack()) router.back(); else navigate('/feed/messages', true); }} />
      {profile.data || match ? <Press style={styles.partner} sink={0.98} label={`${name}, open profile`}
        onPress={event => openProfile({ key: `match:${matchId}`, kind: 'member', name, handle: profile.data?.handle,
          photo: profile.data?.avatar, tie: 'Introduced by Stanley', action: null }, event.nativeEvent)}>
        <PersonAvatar name={name} uri={profile.data?.avatar} handle={profile.data?.handle} size={40} ring={stan.onBrand} />
        <View style={styles.partnerText}>
          <Text accessibilityRole="header" numberOfLines={1} style={styles.partnerName}>{title}</Text>
          {!!profile.data?.handle && <Text numberOfLines={1} style={styles.partnerHandle}>@{profile.data.handle}</Text>}
        </View>
      </Press> : <Text accessibilityRole="header" numberOfLines={1} style={styles.partnerName}>{title}</Text>}
    </SafeAreaView>
    <Thread label={`Messages with ${name}`} list={list} composer={<>
      {action.error ? <View className="px-4 pb-2"><Feedback error={action.error} /></View> : null}
      {loaded && (canSend ? <Composer value={draft} onChange={setDraft} placeholder={`Message ${name}`} busy={action.busy} onSend={() => void submit()} />
        : <Text style={styles.closed}>Messaging is closed for this introduction.</Text>)}
    </>}>
      {!loaded && !error && <ThreadPending />}
      {error && <View className="gap-2"><Feedback error={error} /><Button tone="secondary" onClick={retry}>Retry messages</Button></View>}
      {loaded && !messages.length && <View className="items-center gap-3 py-10">
        <Avatar name={name} size={72} />
        <Text style={type.section}>{name}</Text>
        <Text style={styles.hint}>Say hello to {name}.</Text>
      </View>}
      {messages.map((message, index) => {
        const own = message.authorId === me.userId;
        const previous = messages[index - 1];
        const next = messages[index + 1];
        const stamp = !previous || Date.parse(message.createdAt) - Date.parse(previous.createdAt) > 30 * 60_000;
        const last = !next || next.authorId !== message.authorId || Date.parse(next.createdAt) - Date.parse(message.createdAt) > 30 * 60_000;
        return <View key={message.id} style={[styles.message, last && styles.runEnd]}>
          {stamp && <Text style={styles.stamp}>{postedAt(message.createdAt)}</Text>}
          <Bubble own={own} text={message.text} last={last} label={`${own ? 'You' : name}: ${message.text}`} />
        </View>;
      })}
    </Thread>
  </View>;
}

function StanleyScreen({ me, active }: { me: Me; active: boolean }) {
  const { notes, asks } = useStanley();
  const [draft, setDraft] = useState('');
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const answering = asks.some(item => item.input.kind === 'chat');
  useEffect(() => { if (active) markStanleySeen(); }, [active, notes.length]);
  const submit = () => {
    const message = draft.trim();
    if (!message || answering) return;
    setDraft('');
    void askStanley(me.userId, { kind: 'chat', message, city: stanleyCity(),
      history: notes.slice(-6).map(item => ({ from: item.from, text: item.text.slice(0, 600) })) }, message);
  };
  return <View style={[styles.grow, styles.page]}>
    <Stack.Screen options={{ title: 'Stanley' }} />
    <Thread label="Messages with Stanley" list={list}
      composer={<Composer value={draft} onChange={setDraft} placeholder="Message Stanley" busy={answering} onSend={submit} />}>
      <View style={styles.stanleyIntro}>
        <StanleyFace size={88} />
        <Text style={type.title}>Stanley</Text>
        <Text style={styles.hint}>
          Stanley reads your posts to find creators worth meeting. Ask about your content, your profile or who to meet.
        </Text>
      </View>
      {/* A new message rises in. The history that is there on arrival just appears. */}
      <LayoutAnimationConfig skipEntering>
        {notes.map((item, index) => {
          const own = item.from === 'me';
          const last = notes[index + 1]?.from !== item.from;
          const bubble = <Bubble own={own} tone="stanley" text={item.text} last={last} label={`${own ? 'You' : 'Stanley'}: ${item.text}`} />;
          return <Animated.View key={item.id} entering={riseIn} style={[styles.message, last && styles.runEnd]}>
            {/* His face signs the last of his messages in a run, as a group chat marks who spoke. */}
            {own ? bubble : <View style={styles.signed}>{last ? <StanleyFace size={28} /> : <View style={styles.faceSpace} />}{bubble}</View>}
          </Animated.View>;
        })}
      </LayoutAnimationConfig>
      {asks.length > 0 && <StanleyThinking label={answering ? 'Thinking' : 'Working on it'} />}
    </Thread>
  </View>;
}

function NotificationsScreen({ me, active }: { me: Me; active: boolean }) {
  const inspo = useInspo(active);
  const { notices, loading, error, refresh } = useNotices(me, active, inspo);
  // What was unseen on arrival keeps its dot for this visit.
  const [seen, setSeen] = useState<number>();
  useEffect(() => {
    if (!active) return;
    void AsyncStorage.getItem(seenKey).then(value => Number(value) || 0, () => 0).then(previous => {
      setSeen(previous);
      void AsyncStorage.setItem(seenKey, String(Date.now())).catch(() => {});
    });
  }, [active]);
  // What arrived since the last visit leads, under New; the rest follows under Earlier.
  const fresh = seen === undefined ? [] : notices.filter(notice => Date.parse(notice.at) > seen);
  const earlier = notices.filter(notice => !fresh.includes(notice));
  const sections = [{ title: 'New', notices: fresh, fresh: true }, { title: fresh.length ? 'Earlier' : 'Recent', notices: earlier, fresh: false }]
    .filter(section => section.notices.length);
  return <>
    <Pushed title="Notifications" padded={false}>
      {!notices.length ? error ? <View className="px-5"><ReadError error={error} retry={refresh} /></View> : loading ? <RowsPending heading="section" />
        : <Empty icon={Bell} title="No notifications yet"
          description="Introductions, messages and new videos from your Inspo Groups show up here." />
        : sections.map(section => <View key={section.title} role="list">
          <Text style={[type.section, styles.listSection]} accessibilityRole="header">{section.title}</Text>
          {section.notices.map((notice, index) => <Row key={notice.id} separated={index > 0} name={notice.name} avatar={notice.avatar}
            title={<><Text style={styles.rowStrong}>{notice.actor}</Text> {notice.action}</>} detail={notice.body}
            meta={ago(notice.at)} unread={section.fresh}
            label={`${notice.actor} ${notice.action}. ${notice.body}`} onPress={notice.open} />)}
        </View>)}
    </Pushed>
    <SelectedGroup inspo={inspo} canFollow={me.membership?.status === 'admitted'} />
  </>;
}

export function InspoPage({ me, active }: { me: Me; active: boolean }) {
  const inspo = useInspo(active);
  const { read, action } = inspo;
  const [adding, setAdding] = useState(false);
  const canFollow = me.membership?.status === 'admitted';
  const pull = usePullRefresh(read.data ?? read.error, read.refresh);
  const { width } = useWindowDimensions();
  // Two columns across the page, 16 from each edge and 12 between.
  const tile = (Math.min(width, 672) - 16 * 2 - 12) / 2;
  const boards = useGroupBoards(read.data, active && canFollow);
  const { top } = useSafeAreaInsets();
  // A group just joined, cheered for a moment over the page.
  const [joined, setJoined] = useState<string>();
  const endJoined = useCallback(() => setJoined(undefined), []);
  const join = (handle: string) => { setAdding(false); setJoined(handle); };
  // A long press on a tile offers what the group's sheet does, without opening it first.
  const groupActions = (handle: string, home: boolean) => {
    if (Platform.OS !== 'ios') return inspo.open(handle);
    const canLeave = canFollow && !home;
    const options = ['Videos', 'Leaderboard', 'Creator profile', ...(canLeave ? ['Leave Inspo Group'] : []), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: `@${handle}`, options, cancelButtonIndex: options.length - 1,
      destructiveButtonIndex: canLeave ? 3 : undefined }, index => {
      if (index === 0) inspo.open(handle);
      else if (index === 1) inspo.open(handle, true);
      else if (index === 2) void Linking.openURL(`https://www.instagram.com/${handle}/`).catch(() => {});
      else if (index === 3 && canLeave) void inspo.follow(handle, false);
    });
  };

  return <>
    <TabPage title="Groups" refreshControl={pull}
      hero={<Text lineBreakStrategyIOS="push-out" style={styles.groupsLead}>Each group follows one creator and the videos they’re known for.</Text>}
      right={canFollow ? [{ symbol: adding ? 'xmark' : 'plus', icon: adding ? X : Plus,
        label: adding ? 'Close join Inspo Group' : 'Join an Inspo Group', onPress: () => setAdding(value => !value) }] : []}>
      {!!read.error && <View className="px-4"><ReadError error={read.error} retry={read.refresh} /></View>}
      {!read.error && !read.data && <TilesPending width={tile} />}
      {!inspo.selected && <View className="px-4"><Feedback {...action} /></View>}
      {canFollow && adding && <View style={styles.joinPanel}>
        <Text style={type.section} accessibilityRole="header">Join an Inspo Group</Text>
        <JoinGroup inspo={inspo} onJoined={join} />
      </View>}
      {read.data && (read.data.followed.length === 0 ? <Empty icon={UsersRound}
        title={canFollow ? 'Join your first Inspo Group' : 'No Inspo Groups yet'}
        description={canFollow ? 'Add a creator’s Instagram handle to see their new videos on Home.' : undefined} /> :
        <View role="list" style={styles.grid}>
          {read.data.followed.map((group, index) => <Animated.View key={group.handle}
            entering={index < LANDING ? landInAfter(index * 70) : undefined}>
            <GroupTile group={group} width={tile} tilt={index % 2 ? 1.5 : -1.5}
              home={read.data?.homeGroup === group.handle} onOpen={() => inspo.open(group.handle)}
              onMore={() => groupActions(group.handle, read.data?.homeGroup === group.handle)} />
          </Animated.View>)}
        </View>)}
      {/* What's happening in each group this week, then more groups to join: real things to do under the tiles. */}
      {boards.length > 0 && <View style={styles.groupsSection}>
        <SectionHeader eyebrow="Your standing" title="This week" />
        {boards.map(item => <StandingCard key={item.handle} handle={item.handle} board={item.board}
          onOpen={() => inspo.open(item.handle, true)} />)}
      </View>}
      {canFollow && !adding && <View style={styles.groupsDiscover}><DiscoverList inspo={inspo} onJoined={join} /></View>}
    </TabPage>
    <SelectedGroup inspo={inspo} canFollow={canFollow} />
    {joined && <Cheer key={joined} icon={UsersRound} title={`You joined @${joined}.`} body="Their videos are in your Feed now."
      top={top + 52} onDone={endJoined} />}
  </>;
}

/**
 * A creator as a tile: their picture softened into a cover in their Stan colour, their face on it, and what they're known
 * for. Tiles sit turned a little either way, like Stan's cards on a page.
 */
function GroupTile({ group, home, width, tilt, onOpen, onMore }: {
  group: CreatorGroup; home: boolean; width: number; tilt: number; onOpen: () => void; onMore: () => void;
}) {
  const cover = useAvatar(group.avatar, group.handle);
  const latest = groupVideos(group)[0];
  const filling = populating(group);
  const fresh = postedRecently(latest);
  const knownFor = filling ? `${populatingStatus(group)}…` : group.knownFor ?? (home ? 'Your home group' : 'Inspo Group');
  // The creator's own Stan colour, as their covers in the Feed have.
  const hue = creatorHue(group.handle);
  return <Pressable accessibilityRole="button" accessibilityLabel={`@${group.handle}${home ? ', your home group' : ''}. ${knownFor}`}
    accessibilityHint="Opens Inspo Group" testID={`inspo-row-${group.handle}`} onPress={onOpen} unstable_pressDelay={100}
    onLongPress={onMore} delayLongPress={350} accessibilityActions={[{ name: 'more', label: 'More actions' }]}
    onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'more') onMore(); }}
    style={({ pressed }) => [styles.tile, { width }, pressed && styles.pressedDim]}>
    <View style={[styles.tileCover, { transform: [{ rotate: `${tilt}deg` }] }]}>
      <LinearGradient colors={[hue, palette.navy]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {cover.uri && <>
        <Image key={cover.uri} source={{ uri: cover.uri }} blurRadius={16} onError={cover.onError} style={[StyleSheet.absoluteFill, styles.tileBlur]} />
        <View style={[StyleSheet.absoluteFill, styles.duotone, { backgroundColor: hue }]} />
      </>}
      <View style={styles.tileFace}><CreatorAvatar group={group} size={64} /></View>
      {filling ? <View style={[styles.tileBadge, styles.tileBadgeFresh, styles.tileBadgeWorking]}>
        <StanleyFace size={18} />
        <Text style={[styles.tileBadgeText, styles.tileBadgeTextFresh]}>Setting up</Text>
      </View> : latest && <View style={[styles.tileBadge, fresh && styles.tileBadgeFresh]}>
        <Text style={[styles.tileBadgeText, fresh && styles.tileBadgeTextFresh]}>{fresh ? `New · ${ago(latest.publishedAt)}` : ago(latest.publishedAt)}</Text>
      </View>}
      {home && <View style={styles.tileHome}><Chip label="Home" emoji="🏠" tone="mint" small /></View>}
    </View>
    <Text numberOfLines={1} style={styles.tileHandle}>@{group.handle}</Text>
    <Text numberOfLines={2} lineBreakStrategyIOS="push-out" style={[styles.tileKnown, filling && styles.rowAccent]}>{knownFor}</Text>
  </Pressable>;
}

function CreatorAvatar({ group, size = 48 }: { group: Pick<CreatorGroup, 'handle' | 'avatar'>; size?: number }) {
  return <PersonAvatar name={group.handle} uri={group.avatar} handle={group.handle} size={size} />;
}

function GroupRow({ group, home, separated, onOpen }: { group: CreatorGroup; home: boolean; separated: boolean; onOpen: () => void }) {
  const latest = groupVideos(group)[0];
  const filling = populating(group);
  const knownFor = filling ? `Populating Inspo Group · ${populatingStatus(group)}…`
    : group.knownFor ?? (home ? 'Your home group' : 'Inspo Group');
  return <Row separated={separated} name={group.handle} avatar={group.avatar} accent={filling} detail={knownFor}
    title={<Text style={styles.rowStrong}>@{group.handle}</Text>} meta={latest ? ago(latest.publishedAt) : undefined}
    label={`@${group.handle}. ${knownFor}`} hint="Opens Inspo Group" testID={`inspo-row-${group.handle}`} onPress={onOpen} />;
}

const postedRecently = (video?: CreatorPost) => !!video && Date.now() - Date.parse(video.publishedAt) < 2 * 86_400_000;
const postedThisWeek = (videos: CreatorPost[]) =>
  videos.filter(video => Date.now() - Date.parse(video.publishedAt) < 7 * 86_400_000).length;

/** One video: who posted it and when, the video as its cover, and Stanley's read of it. */
function ActivityCard({ activity, inspo, onOpenGroup, first = false }: { activity: Activity; inspo: Inspo; onOpenGroup?: () => void; first?: boolean }) {
  const { group, post } = activity;
  const key = `${group.handle}:${post.id}`;
  const thisWeek = postedThisWeek(groupVideos(group));
  return <View style={[styles.post, !first && styles.postDivided, !onOpenGroup && styles.postInSheet]}>
    {!onOpenGroup ? <Text style={styles.postDate}>{postedAt(post.publishedAt)}</Text>
    : <Pressable onPress={onOpenGroup} accessibilityRole="button"
      accessibilityHint="Opens Inspo Group" style={({ pressed }) => [styles.postHead, pressed && styles.pressedDim]}>
      <CreatorAvatar group={group} size={40} />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} style={styles.postWho}>@{group.handle}<Text style={styles.postWhen}>  {ago(post.publishedAt)}</Text></Text>
        {!!group.knownFor && <Text numberOfLines={1} style={styles.postMeta}>{group.knownFor}</Text>}
      </View>
      {thisWeek > 1 && <Chip label={`${thisWeek} this week`} emoji="🔥" tone="gold" small />}
    </Pressable>}
    <InstagramVideo post={post} poster={group.avatar} posterHandle={group.handle} hue={creatorHue(group.handle)} title={activityTitle(activity)} playing={inspo.playing === key}
      onPlay={() => inspo.setPlaying(key)} onStop={() => inspo.setPlaying(undefined)}>
      <StanleyDescription preview={post.preview} />
    </InstagramVideo>
  </View>;
}

/** Stanley's read of a video, signed with his face. */
function StanleyDescription({ preview }: { preview: CreatorPost['preview'] }) {
  const [expanded, setExpanded] = useState(false);
  if (preview?.status !== 'pending' && preview?.status !== 'ready') return null;
  // ponytail: length heuristic for "more"; measure rendered lines if short texts get clipped.
  const long = preview.status === 'ready' && preview.text.length > 120;
  return <Pressable disabled={!long} accessibilityRole={long ? 'button' : undefined} accessibilityState={long ? { expanded } : undefined}
    onPress={() => setExpanded(value => !value)} style={({ pressed }) => [styles.take, pressed && styles.pressedDim]}>
    <StanleyFace size={26} />
    <View className="min-w-0 flex-1 gap-1">
      <Text style={styles.takeText} lineBreakStrategyIOS="push-out" numberOfLines={long && !expanded ? 3 : undefined}>
        <Text style={styles.takeName}>Stanley </Text>
        {preview.status === 'ready' ? preview.text : 'is watching it and writing a description…'}
      </Text>
      {long && <Text style={styles.more}>{expanded ? 'Show less' : 'Read more'}</Text>}
    </View>
  </Pressable>;
}

/** The creator at the top of their group's sheet. Tapping them opens their card. */
function CreatorFace({ group, videos }: { group: CreatorGroup; videos: number }) {
  const openProfile = useProfile();
  return <Press label={`@${group.handle}`} hint="Opens their profile" sink={0.94}
    onPress={event => openProfile({ key: `creator:${group.handle}`, kind: 'creator', name: `@${group.handle}`, handle: group.handle,
      photo: group.avatar, knownFor: group.knownFor, stats: videos ? [{ value: videos, label: videos === 1 ? 'recent video' : 'recent videos' }] : [] },
    event.nativeEvent)}>
    <CreatorAvatar group={group} size={84} />
  </Press>;
}

function SelectedGroup({ inspo, canFollow }: { inspo: Inspo; canFollow: boolean }) {
  const { navigate } = useRuntime();
  const reduceMotion = useReducedMotion();
  const { read, action, follow, selected, setSelected, board, setBoard } = inspo;
  const [climb, setClimb] = useState<{ from: number; to: number; at: number }>();
  const endClimb = useCallback(() => setClimb(undefined), []);
  const group = read.data?.followed.find(item => item.handle === selected);
  if (!group) return null;
  const home = read.data?.homeGroup === group.handle;
  const videos = groupVideos(group);
  const close = () => { setSelected(undefined); inspo.setPlaying(undefined); setBoard(false); setClimb(undefined); };

  return <Modal visible animationType={reduceMotion ? 'fade' : 'slide'} presentationStyle="pageSheet"
    allowSwipeDismissal onRequestClose={close}>
    {/* Its own host for profile cards: iOS presents a card over this sheet only from inside it. */}
    <ProfileProvider>
    <SafeAreaView style={[styles.grow, { backgroundColor: stan.surface }]} edges={['left', 'right', 'bottom']} accessibilityViewIsModal>
      <View style={styles.grabber} />
      <Pressable accessibilityRole="button" accessibilityLabel="Close Inspo Group" hitSlop={10} onPress={close}
        style={({ pressed }) => [styles.sheetClose, pressed && styles.pressedDim]}>
        <X size={17} color={stan.muted} aria-hidden />
      </Pressable>
      <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets>
        <View style={styles.sheetHero}>
          <CreatorFace group={group} videos={videos.length} />
          <Text style={[type.title, styles.center]} accessibilityRole="header" numberOfLines={1}>@{group.handle}</Text>
          {/* Who they are, where Stanley has looked them up: their name and city, then what they make. */}
          {(group.name || group.place) && <Text style={styles.sheetWho}>{[group.name, group.place].filter(Boolean).join(' · ')}</Text>}
          <Text style={[styles.hint, styles.newBody]}>{group.about ?? group.knownFor ?? 'Inspo Group'}</Text>
          <View style={styles.sheetActions}>
            {/* Wrapped so the chip centres on the row; the kit's chip keeps its width in a column by aligning to the start. */}
            {home && <View><Chip label="Your home group" emoji="🏠" tone="mint" /></View>}
            <StanButton label="Instagram" tone="soft" size="sm" icon={ArrowUpRight} arrow={false} inline
              accessibilityLabel={`Open @${group.handle} on Instagram`}
              onPress={() => void Linking.openURL(`https://www.instagram.com/${group.handle}/`).catch(() => {})} />
          </View>
        </View>
        {canFollow && <View style={styles.sheetSegments}>
          <Segments value={board ? 'board' : 'videos'} onChange={value => { inspo.setPlaying(undefined); setBoard(value === 'board'); }}
            options={[{ value: 'videos', label: 'Videos' }, { value: 'board', label: 'Leaderboard' }]} />
        </View>}
        {board ? <GroupBoard handle={group.handle} onClimb={(from, to) => setClimb({ from, to, at: Date.now() })} /> : <View>
          {/* A new group: its videos are still coming, so Stanley shows what he's doing until they land. */}
          {group.mediaStatus === 'pending' ? <GroupSettingUp handle={group.handle} stage="videos" />
            : populating(group) && <View className="gap-1 pb-4">
              <StanleyThinking label="Populating Inspo Group" />
              <Copy className="muted">{populatingStatus(group)}…</Copy>
            </View>}
          <Arriving key={group.handle} waiting={group.mediaStatus === 'pending'}>
            {videos.length === 0 && <Empty art="play" title="No videos yet" description={unavailableVideos(group)} />}
            {videos.length > 0 && group.mediaStatus === 'unavailable' && <Text style={styles.hint}>Showing the last available videos.</Text>}
            {videos.map((post, index) => <ActivityCard key={post.id} first={index === 0} activity={{ group, post }} inspo={inspo} />)}
          </Arriving>
        </View>}
        <View style={styles.sheetFoot}>
          {home && <Button tone="secondary" onClick={() => { close(); navigate('/circle'); }}>View your group</Button>}
          {canFollow && !home && <Button tone="ghost" disabled={action.busy} onClick={async () => {
            if (await follow(group.handle, false)) close();
          }}>Leave Inspo Group</Button>}
          <Feedback busy={action.busy} error={action.error} />
        </View>
      </ScrollView>
      {climb && <ClimbToast key={climb.at} from={climb.from} to={climb.to} onDone={endClimb} />}
    </SafeAreaView>
    </ProfileProvider>
  </Modal>;
}

/** An Inspo Group's weekly leaderboard: post in the group or check in beside another member to earn XP. */
function GroupBoard({ handle, onClimb }: { handle: string; onClimb: (from: number, to: number) => void }) {
  const { request } = useRuntime();
  const read = useRead<GroupLeaderboard>(`/feed/leaderboard?handle=${encodeURIComponent(handle)}`);
  const action = useAction();
  const [draft, setDraft] = useState('');
  const [note, setNote] = useState('');
  const board = read.data;
  // Where you stood when the board first loaded, so a post or a check-in that carries you up can be cheered.
  const [openedAt, setOpenedAt] = useState<number>();
  if (board && openedAt === undefined) setOpenedAt(rankOf(board));
  const rank = board ? rankOf(board) : undefined;
  const lastRank = useRef<number>(undefined);
  useEffect(() => {
    if (rank === undefined) return;
    const before = lastRank.current;
    lastRank.current = rank;
    if (before !== undefined && rank < before) onClimb(before, rank);
  }, [onClimb, rank]);

  const post = async () => {
    const text = draft.trim();
    setNote('');
    if (text && await action.mutate<GroupLeaderboard>('/feed/post', 'POST', { handle, text })) setDraft('');
  };
  const checkIn = async () => {
    setNote('');
    const result = await action.run(async () => {
      if (!(await Location.requestForegroundPermissionsAsync()).granted) throw new Error('Allow location to check in at a meetup.');
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      return request<GroupCheckin>('/feed/checkin', 'POST', { handle, lat: coords.latitude, lng: coords.longitude }, requestUuid());
    });
    if (!result) return;
    read.refresh();
    setNote(result.met.length ? `You met up with ${result.met.join(' and ')}. +${groupXp.meetup} XP each.`
      : result.nearby ? 'You’ve already earned today’s meetup XP with everyone here.'
      : `You’re checked in. Have another group member check in beside you within ${groupXp.minutes} minutes.`);
  };

  return <View style={styles.board}>
    {!!read.error && <ReadError error={read.error} retry={read.refresh} />}
    {!read.error && !board && <StandingsPending />}
    {board && <Standings handle={handle} board={board} climbedHere={openedAt && rank ? Math.max(0, openedAt - rank) : 0} />}
    <View className="gap-2 pt-2">
      <Button disabled={action.busy} onClick={() => void checkIn()}>Check in at a meetup</Button>
      <Text style={[styles.hint, styles.left, styles.boardNote]}>
        {note || `When two members check in within ${groupXp.metres} m of each other, your locations verify the meetup. A location is deleted after ${groupXp.minutes} minutes.`}
      </Text>
    </View>
    <Text style={[type.section, styles.boardPosts]} accessibilityRole="header">Posts</Text>
    <View style={styles.boardComposer}>
      <Composer value={draft} onChange={setDraft} placeholder={`Post to the @${handle} group`} busy={action.busy} onSend={() => void post()} />
    </View>
    <Feedback busy={action.busy} error={action.error} />
    {board?.posts.map((item, index) => <View key={item.id}>
      {index > 0 && <View style={[styles.rowDivider, styles.postDividerInset]} />}
      <View style={styles.groupPost}>
        <PersonAvatar name={item.name} handle={item.authorHandle} size={36} />
        <View style={styles.rowText}>
          <Text numberOfLines={1} style={styles.rowTitle}><Text style={styles.rowStrong}>{item.name}</Text>
            <Text style={styles.rowWhen}>  {item.xp ? `+${item.xp} XP · ` : ''}{ago(item.createdAt)}</Text></Text>
          <Text style={styles.bubbleText}>{item.text}</Text>
          {!!photoAddress(item.photo) && <Image source={{ uri: photoAddress(item.photo)! }} accessibilityLabel={`${item.name}’s meetup photo`}
            style={styles.postPhoto} />}
        </View>
      </View>
    </View>)}
  </View>;
}

export function InboxPage({ me, active }: { me: Me; active: boolean }) {
  const read = useRead<Inbox>(active ? '/inbox' : null);
  const matches = read.data?.matches ?? [];
  return <>
    <PageHeading title="Inbox" description="Your introductions and conversations." />
    {read.error ? <ReadError error={read.error} retry={read.refresh} /> : !read.data ? <Pending style={styles.pendingCards}>
      {[[46, 66], [58, 52], [40, 60]].map(([name, status]) => <StanCard key={name} style={styles.pendingCard}>
        <Bone size={48} />
        <View style={styles.pendingCardText}><Bone width={`${name}%`} height={13} line={24} /><Bone width={`${status}%`} height={11} line={20} /></View>
      </StanCard>)}
    </Pending> :
      matches.length === 0 ? <Empty title="No introductions yet" icon={InboxIcon}
        description="When a matching round pairs you with another creator, the introduction will appear here.">
        <LinkButton to="/rounds" secondary>View matching round</LinkButton>
      </Empty> : <View className="gap-2">{matches.map(match => <Link key={match.id} to={`/matches/${match.id}`} className="member-card panel">
        <View className="flex-row items-center gap-3">
          <Avatar name={match.partnerName ?? 'Creator'} />
          <View className="min-w-0 flex-1 gap-1">
            <Typography weight="semibold">{match.partnerName ?? 'Creator introduction'}</Typography>
            <Typography type="body-sm" color={match.status === 'offered' ? 'default' : 'muted'}
              className={match.status === 'offered' ? 'text-accent' : undefined}>
              {match.status === 'offered' ? 'New introduction' : titleCase(match.status)}
              {' · '}{dateOnly(match.createdAt, me.profile?.timezone)}
            </Typography>
          </View>
        </View>
      </Link>)}</View>}
    {me.membership?.status === 'admitted' && <Link to="/connections">Connections and invitations <ArrowRight size={16} aria-hidden /></Link>}
    {me.curator && <Link to="/curator">Curator tools <ArrowRight size={16} aria-hidden /></Link>}
  </>;
}
