import { barTitles, stan, type } from '../ui/theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Location from 'expo-location';
import { router, Stack } from 'expo-router';
import { Button as HeroButton } from 'heroui-native/button';
import { Input as HeroInput } from 'heroui-native/input';
import { PressableFeedback } from 'heroui-native/pressable-feedback';
import { Spinner } from 'heroui-native/spinner';
import { Typography } from 'heroui-native/text';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Image, Keyboard, Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewProps } from 'react-native';
import Animated, { LayoutAnimationConfig, useAnimatedKeyboard, useAnimatedStyle, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { groupXp, type CreatorFeed, type CreatorGroup, type CreatorPost, type GroupCheckin, type GroupLeaderboard, type Inbox,
  type NetworkActivityFeed } from '../../web/lib/contracts/feed';
import type { ContactEdges } from '../../web/lib/contracts/contacts';
import type { Me } from '../../web/lib/contracts/member';
import type { MessagePage, RoundMessage } from '../../web/lib/contracts/round';
import { useMapInsets } from '../creator-map/insets';
import { findPerson, type WebPerson } from '../creator-map/people';
import { Block, Copy } from '../ui/Content';
import { pageVisible } from '../ui/environment';
import { InstagramVideo } from './InstagramVideo';
import { useMatchMessages } from './Rounds';
import { StanleyFace, StanleyThinking } from './Stanley';
import { askStanley, markStanleySeen, stanleyCity, StanleyButton, useStanley } from './StanleyChat';
import { Field, Form, Input } from '../ui/Form';
import { Avatar, Button, Empty, Feedback, Link, LinkButton, Loading, NotFound, PageHeading, Panel, ReadError, SourceLink } from '../ui/Kit';
import { ArrowRight, ArrowUp, Bell, ChevronLeft, ChevronRight, Clapperboard, Coffee, Inbox as InboxIcon, MapPin, MessagesSquare, Plus, RefreshCw, Search, Trophy, UsersRound, X, type LucideIcon } from '../ui/icons';
import { buttonFeedback, riseIn } from '../ui/nativeMotion';
import { dateOnly, requestUuid, stringValue, titleCase, TORONTO, useAction, useRead, useRuntime } from './runtime';

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TORONTO });
const shortDate = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', timeZone: TORONTO });
const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TORONTO });
const styles = StyleSheet.create({
  // Every list row: a 48 avatar, 12 to the text, and a divider that starts where the text does.
  row: { minHeight: 76, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  rowTitle: { flex: 1, minWidth: 0, fontSize: 16, lineHeight: 21, color: stan.ink },
  rowStrong: { fontWeight: '600' },
  rowWhen: { fontSize: 14, lineHeight: 21, color: stan.faint, fontVariant: ['tabular-nums'] },
  rowDetail: { fontSize: 15, lineHeight: 20, color: stan.muted },
  rowAccent: { color: stan.accent },
  searchField: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, marginHorizontal: 16, marginTop: 4, marginBottom: 8,
    paddingHorizontal: 12, borderRadius: 12, borderCurve: 'continuous', backgroundColor: stan.soft },
  searchInput: { flex: 1, height: 40, fontSize: 17, color: stan.ink },
  noMatch: { paddingHorizontal: 24, paddingTop: 24 },
  newHero: { alignItems: 'center', gap: 10, paddingTop: 8, paddingBottom: 8 },
  newMark: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.tint },
  newAt: { ...type.title, fontSize: 34, lineHeight: 40, color: stan.accent },
  newBody: { maxWidth: 300 },
  center: { textAlign: 'center' },
  discoverTitle: { paddingTop: 18, paddingBottom: 6 },
  discoverRow: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12 },
  discoverDivider: { marginLeft: 52 },
  joinPill: { minHeight: 32, paddingHorizontal: 16, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.tint },
  joinPillText: { fontSize: 15, fontWeight: '600', color: stan.accent },
  listSection: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 6 },
  pinned: { paddingHorizontal: 16, paddingBottom: 4 },
  rowPressed: { backgroundColor: stan.soft },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  // Sits on the avatar's shoulder, ringed in the page colour, as a badge does.
  unread: { position: 'absolute', top: 0, right: -1, width: 14, height: 14, borderRadius: 7, borderWidth: 2.5, borderColor: stan.surface,
    backgroundColor: stan.accent },
  figures: { fontVariant: ['tabular-nums'] },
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
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  // Without Liquid Glass, a white disc stands in.
  roundFrosted: { backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: stan.fieldLine,
    boxShadow: '0 1px 3px rgba(20, 38, 88, 0.1)' },
  roundPressed: { backgroundColor: stan.soft },
  badge: { position: 'absolute', top: -5, right: -5, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center', backgroundColor: stan.danger, borderWidth: 2, borderColor: '#fff' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  grow: { flex: 1 },
  thread: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 16 },
  message: { gap: 6, marginBottom: 2 },
  runEnd: { marginBottom: 10 },
  stamp: { alignSelf: 'center', marginTop: 8, marginBottom: 4, fontSize: 12, fontWeight: '500', color: stan.faint },
  bubble: { maxWidth: '80%', borderRadius: 20, borderCurve: 'continuous', paddingHorizontal: 14, paddingVertical: 9 },
  bubbleText: { fontSize: 16, lineHeight: 22, color: stan.ink },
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
    borderCurve: 'continuous', fontSize: 16, lineHeight: 20, color: stan.ink, backgroundColor: stan.soft },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.accent },
  sendIdle: { backgroundColor: stan.tintLine },
  closed: { paddingHorizontal: 20, paddingVertical: 12, textAlign: 'center', fontSize: 14, color: stan.muted },
  hint: { fontSize: 15, lineHeight: 21, color: stan.muted, textAlign: 'center' },
  signed: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  faceSpace: { width: 28 },
  stanleyIntro: { alignItems: 'center', gap: 10, paddingHorizontal: 24, paddingTop: 12, paddingBottom: 24 },
  pill: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.accent },
  pillText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  pressedDim: { opacity: 0.6 },
  rail: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 8, gap: 4 },
  railItem: { width: 76, alignItems: 'center', gap: 6 },
  // Every face sits in the same ring box, so fresh and seen line up; only fresh ones colour it.
  ring: { width: 68, height: 68, borderRadius: 34, padding: 3, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  ringFresh: { borderColor: stan.accent },
  railNew: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.tint },
  railLabel: { fontSize: 12, lineHeight: 15, fontWeight: '500', color: stan.ink, maxWidth: 72 },
  coffee: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingRight: 10, paddingVertical: 12,
    borderRadius: 20, borderCurve: 'continuous', backgroundColor: stan.tint },
  coffeeIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  coffeeTitle: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: stan.ink },
  coffeeBody: { fontSize: 14, lineHeight: 19, color: stan.muted },
  sectionTitle: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 14 },
  fillingRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, paddingHorizontal: 4 },
  post: { gap: 12, paddingHorizontal: 16, paddingBottom: 26 },
  // Posts part with a hairline that stops short of the edges, as a list's does.
  postDivided: { paddingTop: 22, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stan.line },
  postInSheet: { paddingHorizontal: 0 },
  postHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  postWho: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: stan.ink },
  postWhen: { fontWeight: '400', color: stan.faint },
  postMeta: { fontSize: 13, lineHeight: 18, color: stan.muted },
  postCount: { fontSize: 12, fontWeight: '600', color: stan.accent, fontVariant: ['tabular-nums'] },
  take: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 4 },
  takeText: { fontSize: 15, lineHeight: 21, color: stan.muted },
  takeName: { fontWeight: '600', color: stan.ink },
  more: { fontSize: 14, fontWeight: '600', color: stan.accent },
});

// Older iOS 26 betas lack the glass API, so check both before asking for Liquid Glass.
const liquid = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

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

function unavailableVideos(group: CreatorGroup) {
  if (group.mediaStatus === 'unconfigured') return 'Instagram posts aren’t connected yet.';
  return group.mediaStatus === 'unavailable' ? 'Recent videos could not be loaded.' : 'No recent public videos.';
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
  const open = (handle: string) => { setPlaying(undefined); setSelected(handle); };
  return { read, action, follow, selected, setSelected, open, playing, setPlaying };
}

type Inspo = ReturnType<typeof useInspo>;

const notPulled = Symbol('not pulled');

/** Pull to refresh that keeps spinning until the list has new data, as iOS lists do. `settled` is the last result of the read. */
function usePullRefresh(settled: unknown, refresh: () => void) {
  const [pulled, setPulled] = useState<unknown>(notPulled);
  // The read returns a new object each time, so the spinner stops when `settled` is no longer the one that was pulled.
  return <RefreshControl tintColor={stan.muted} refreshing={pulled === settled}
    onRefresh={() => { setPulled(settled); refresh(); }} />;
}

/** Spins from the tap until the read lands, on the same signal as `usePullRefresh`. */
function RefreshButton({ settled, onPress }: { settled: unknown; onPress: () => void }) {
  const [pressed, setPressed] = useState<unknown>(notPulled);
  const refreshing = pressed === settled;
  return <HeroButton variant="ghost" isIconOnly className="size-11" animation={buttonFeedback}
    accessibilityLabel="Refresh" accessibilityState={{ busy: refreshing }} onPress={() => { setPressed(settled); onPress(); }}>
    {refreshing ? <Spinner size="sm" color={stan.muted} /> : <RefreshCw size={18} color={stan.muted} aria-hidden />}
  </HeroButton>;
}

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

/** What other members posted in your Inspo Groups. */
function useGroupPosts(feed: CreatorFeed | undefined, enabled: boolean) {
  const { request } = useRuntime();
  const [posts, setPosts] = useState<GroupPost[]>([]);
  // ponytail: one request per group, for the first six groups; add a /feed/network endpoint if people join more.
  const handles = enabled ? (feed?.followed ?? []).slice(0, 6).map(group => group.handle).join(',') : '';
  useEffect(() => {
    if (!handles) return;
    let live = true;
    void Promise.all(handles.split(',').map(handle =>
      request<GroupLeaderboard>(`/feed/leaderboard?handle=${encodeURIComponent(handle)}`).then(
        board => board.posts.filter(post => post.userId !== board.me).map(post => ({ ...post, handle })), () => [])))
      .then(found => { if (live) setPosts(found.flat()); });
    return () => { live = false; };
  }, [handles, request]);
  return posts;
}

/** Under the globe: what people across your network are doing, newest first. Items whose person is on the globe fly to them. */
export function NetworkFeed({ me, active, people, onFocus, scroll }: {
  me: Me; active: boolean; people: WebPerson[]; onFocus: (person: WebPerson, videoUrl?: string) => void; scroll?: ScrollViewProps;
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
  const posts = useGroupPosts(inspo.read.data, active && canFollow);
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
  const others = people.length - 1;
  const loading = (!data && !error) || data?.status === 'pending'
    || (canReadGroups && !inspo.read.data && !inspo.read.error);
  const refreshFeed = () => { refresh(); inspo.read.refresh(); inbox.refresh(); };
  const pull = usePullRefresh(data ?? error, refreshFeed);

  return <>
    <ScrollView {...scroll} className="flex-1" contentContainerStyle={{ paddingBottom: bottom + 16 }}
      refreshControl={pull}>
      <View style={styles.listHeader}>
        <Typography weight="semibold" accessibilityRole="header">Your network</Typography>
        {others > 0 && <Typography type="body-sm" color="muted" style={styles.figures}>
          {others} {others === 1 ? 'person' : 'people'}
        </Typography>}
      </View>
      {!items.length ? loading ? <Loading />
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
    </ScrollView>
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
  const filling = read.data?.followed.filter(populating) ?? [];
  const pull = usePullRefresh(read.data ?? read.error, () => { read.refresh(); notices.refresh(); });

  return <>
    <LargeTitle title="Feed" />
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button icon="plus" accessibilityLabel="New Inspo Group" disabled={!canFollow} onPress={() => navigate('/feed/new-group')} />
    </Stack.Toolbar>
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button icon="magnifyingglass" accessibilityLabel="Search Inspo Groups" onPress={() => navigate('/feed/search')} />
      <Stack.Toolbar.Button icon="bubble.left.and.bubble.right" accessibilityLabel="Messages" onPress={() => navigate('/feed/messages')} />
      <Stack.Toolbar.Button icon="bell" accessibilityLabel={unread ? `Notifications, ${unread} new` : 'Notifications'}
        onPress={() => navigate('/feed/notifications')}>
        {unread > 0 && <Stack.Toolbar.Badge>{unread > 9 ? '9+' : String(unread)}</Stack.Toolbar.Badge>}
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
    <ScrollView style={styles.page} contentInsetAdjustmentBehavior="automatic" automaticallyAdjustsScrollIndicatorInsets
      contentContainerClassName="mx-auto w-full max-w-2xl pb-10" refreshControl={pull}>
      {/* The groups you follow, as faces: the first thing a feed of people should show. */}
      {read.data && read.data.followed.length > 0 && <GroupRail groups={read.data.followed} canFollow={canFollow}
        onOpen={inspo.open} onNew={() => navigate('/feed/new-group')} />}
      <View className="gap-3 px-5 pb-2 pt-3">
        {!!me.instagramHandle && <StanleyButton />}
        {canFollow && <CoffeeCard onFind={() => navigate('/rounds')} />}
      </View>
      {!!read.error && <View className="px-5"><ReadError error={read.error} retry={read.refresh} /></View>}
      {!read.error && !read.data && <View className="px-5"><Loading /></View>}
      {filling.length > 0 && <View className="gap-1 px-5 pt-4">
        <StanleyThinking label={filling.length === 1 ? 'Populating your Inspo Group' : `Populating ${filling.length} Inspo Groups`} />
        {filling.map(group => <Pressable key={group.handle} accessibilityRole="button" accessibilityHint="Opens Inspo Group"
          onPress={() => inspo.open(group.handle)} unstable_pressDelay={130}
          style={({ pressed }) => [styles.fillingRow, pressed && styles.rowPressed]}>
          <CreatorAvatar group={group} size={40} />
          <View className="min-w-0 flex-1 gap-0.5">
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
        : <Text style={[type.section, styles.sectionTitle]} accessibilityRole="header">Latest from your groups</Text>)}
      {activities.map((activity, index) => <ActivityCard key={`${activity.group.handle}:${activity.post.id}`} first={index === 0}
        activity={activity} inspo={inspo} onOpenGroup={() => inspo.open(activity.group.handle)} />)}
    </ScrollView>
    <SelectedGroup inspo={inspo} canFollow={canFollow} />
  </>;
}

/** A tab's own title: the system's large title in the brand face, which shrinks into the bar on scroll. */
export function LargeTitle({ title }: { title: string }) {
  return <Stack.Screen options={{ headerShown: true, title, headerLargeTitle: true, headerTransparent: true,
    headerShadowVisible: false, headerLargeTitleShadowVisible: false, ...barTitles, headerTintColor: stan.ink }} />;
}

/** Your Inspo Groups as a row of faces. A ring means the creator posted in the last two days. */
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
        <View style={[styles.ring, fresh && styles.ringFresh]}><CreatorAvatar group={group} size={58} /></View>
        <Text style={styles.railLabel} numberOfLines={1}>{group.handle}</Text>
      </Pressable>;
    })}
    {canFollow && <Pressable accessibilityRole="button" accessibilityLabel="New Inspo Group" onPress={onNew}
      style={({ pressed }) => [styles.railItem, pressed && styles.pressedDim]}>
      <View style={styles.ring}><View style={styles.railNew}><Plus size={24} color={stan.accent} strokeWidth={2.25} aria-hidden /></View></View>
      <Text style={[styles.railLabel, { color: stan.accent }]} numberOfLines={1}>New group</Text>
    </Pressable>}
  </ScrollView>;
}

/** The week's one ask: meet a creator for coffee. */
function CoffeeCard({ onFind }: { onFind: () => void }) {
  return <View style={styles.coffee}>
    <View style={styles.coffeeIcon}><Coffee size={20} color={stan.accent} strokeWidth={2.1} aria-hidden /></View>
    <View className="min-w-0 flex-1 gap-0.5">
      <Text style={styles.coffeeTitle}>Coffee this week</Text>
      <Text style={styles.coffeeBody}>Meet a creator from your circle.</Text>
    </View>
    <PressableFeedback animation={buttonFeedback} accessibilityRole="button" onPress={onFind} style={styles.pill}>
      <Text style={styles.pillText}>Find a match</Text>
    </PressableFeedback>
  </View>;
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
          <Text numberOfLines={2} style={styles.rowTitle}>{title}</Text>
          <View style={styles.rowMeta}>
            {pin && <MapPin size={13} color={stan.faint} aria-hidden />}
            {!!meta && <Text style={styles.rowWhen}>{meta}</Text>}
          </View>
        </View>
        {!!detail && <Text numberOfLines={2} style={[styles.rowDetail, accent && styles.rowAccent]}>{detail}</Text>}
      </View>
    </Pressable>
  </>;
}

/** The surface a list of rows sits on. */
/** Rows run edge to edge on the page, parted by hairlines that start where the text does. */
function List({ children }: { children: ReactNode }) {
  return <View role="list">{children}</View>;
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

export function RoundButton({ label, icon: Icon, onPress, disabled, children }: {
  label: string; icon: LucideIcon; onPress: () => void; disabled?: boolean; children?: ReactNode;
}) {
  // The badge sits outside the glass, which clips to its circle. Fading the glass itself would break the effect, so only the icon dims.
  return <View>
    <GlassView glassEffectStyle="regular" colorScheme="light" isInteractive={!disabled} style={[styles.round, !liquid && styles.roundFrosted]}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled}
        onPress={onPress} style={({ pressed }) => [styles.round, pressed && !liquid && styles.roundPressed, disabled && { opacity: 0.4 }]}>
        <Icon size={21} color={stan.ink} strokeWidth={2.2} aria-hidden />
      </Pressable>
    </GlassView>
    {children}
  </View>;
}

function JoinGroup({ inspo, onJoined }: { inspo: Inspo; onJoined: () => void }) {
  const { read, action, follow } = inspo;
  return <>
    <Form onSubmit={async (values, _, reset) => {
      if (await follow(stringValue(values, 'handle'), true)) {
        reset();
        onJoined();
      }
    }}>
      <Field label="Creator’s Instagram handle"><Input name="handle" placeholder="@creator" required maxLength={100} autoCapitalize="none" /></Field>
      <Button type="submit" disabled={action.busy}>Join Inspo Group</Button>
    </Form>
    {!!read.data?.discover.length && <View role="list">
      <Text style={[type.section, styles.discoverTitle]} accessibilityRole="header">Other Inspo Groups</Text>
      {read.data.discover.map((handle, index) => <View key={handle}>
        {index > 0 && <View style={[styles.rowDivider, styles.discoverDivider]} />}
        <View style={styles.discoverRow}>
          <Avatar name={handle} size={40} />
          <Text numberOfLines={1} style={[styles.rowTitle, styles.rowStrong]}>@{handle}</Text>
          <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel={`Join @${handle}`}
            isDisabled={action.busy} onPress={async () => { if (await follow(handle, true)) onJoined(); }} style={styles.joinPill}>
            <Text style={styles.joinPillText}>Join</Text>
          </PressableFeedback>
        </View>
      </View>)}
    </View>}
  </>;
}

function NewGroupScreen({ active }: { active: boolean }) {
  const { navigate } = useRuntime();
  const inspo = useInspo(active);
  return <Pushed title="New Inspo Group">
    <View style={styles.newHero}>
      <View style={styles.newMark}><Text style={styles.newAt}>@</Text></View>
      <Text style={[type.title, styles.center]}>Follow a creator</Text>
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
      {!inspo.read.error && !inspo.read.data ? <Loading /> : groups.length === 0 ? <Empty icon={UsersRound} title="No Inspo Groups yet"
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
  return <Pushed title="Messages" padded={false}>
    {/* Stanley is always here, pinned above the people. */}
    <View style={styles.pinned}><StanleyButton /></View>
    {inbox.error ? <View className="px-5"><ReadError error={inbox.error} retry={inbox.refresh} /></View>
      : !conversations ? <Loading /> : !conversations.length ? <Empty icon={MessagesSquare}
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
function Thread({ label, list, composer, children }: {
  label: string; list: RefObject<ComponentRef<typeof ScrollView> | null>; composer: ReactNode; children: ReactNode;
}) {
  const keyboard = useAnimatedKeyboard();
  const { bottom } = useSafeAreaInsets();
  const dock = useAnimatedStyle(() => ({ paddingBottom: Math.max(keyboard.height.value, bottom) }));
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
function Composer({ value, onChange, placeholder, busy, onSend }: {
  value: string; onChange: (text: string) => void; placeholder: string; busy: boolean; onSend: () => void;
}) {
  const ready = !busy && !!value.trim();
  return <View style={styles.composer}>
    <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={stan.faint} maxLength={1000}
      multiline accessibilityLabel="Message" style={styles.composerField} />
    <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel="Send"
      isDisabled={!ready} onPress={onSend} style={[styles.send, !ready && styles.sendIdle]}>
      <ArrowUp size={20} color="#fff" strokeWidth={2.5} aria-hidden />
    </PressableFeedback>
  </View>;
}

/** One message. Runs from the same person sit close, and only the last of a run gets the tucked corner. */
function Bubble({ own, text, tone = 'person', last, label }: { own: boolean; text: string; tone?: 'person' | 'stanley'; last: boolean; label: string }) {
  return <View accessible accessibilityLabel={label} style={[styles.bubble, own ? styles.ownBubble : tone === 'stanley' ? styles.stanleyBubble : styles.theirBubble,
    last && (own ? styles.ownTail : styles.theirTail)]}>
    <Text style={[styles.bubbleText, own && styles.ownText]}>{text}</Text>
  </View>;
}

function ChatScreen({ me, matchId }: { me: Me; matchId: string }) {
  const inbox = useRead<Inbox>('/inbox');
  const match = inbox.data?.matches.find(item => item.id === matchId);
  const name = match ? partnerName(match) : 'Messages';
  // The server reports whether this thread accepts new messages.
  const { messages, error, loaded, canSend, retry, send, action } = useMatchMessages(matchId, true);
  const [draft, setDraft] = useState('');
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const submit = async () => {
    const text = draft.trim();
    if (text && await send(text)) setDraft(current => current.trim() === text ? '' : current);
  };
  return <View style={[styles.grow, styles.page]}>
    <Stack.Screen options={{ title: name }} />
    <Thread label={`Messages with ${name}`} list={list} composer={<>
      {action.error ? <View className="px-4 pb-2"><Feedback error={action.error} /></View> : null}
      {loaded && (canSend ? <Composer value={draft} onChange={setDraft} placeholder={`Message ${name}`} busy={action.busy} onSend={() => void submit()} />
        : <Text style={styles.closed}>Messaging is closed for this introduction.</Text>)}
    </>}>
      {!loaded && !error && <Loading />}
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
      {!notices.length ? error ? <View className="px-5"><ReadError error={error} retry={refresh} /></View> : loading ? <Loading />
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

  return <>
    <View className="gap-1">
      <View className="flex-row items-center justify-between gap-3">
        <PageHeading title="Groups" />
        <View className="flex-row items-center gap-1">
          <RefreshButton settled={read.data ?? read.error} onPress={read.refresh} />
          {canFollow && <HeroButton variant="secondary" isIconOnly className="size-11" animation={buttonFeedback}
            accessibilityLabel={adding ? 'Close join Inspo Group' : 'Join an Inspo Group'}
            accessibilityState={{ expanded: adding }} onPress={() => setAdding(value => !value)}>
            {adding ? <X size={21} color={stan.accent} aria-hidden /> : <Plus size={23} color={stan.accent} aria-hidden />}
          </HeroButton>}
        </View>
      </View>
      <Typography color="muted">Each group follows one creator and the videos they’re known for.</Typography>
    </View>
    {read.error && <ReadError error={read.error} retry={read.refresh} />}
    {!read.error && !read.data && <Loading />}
    {!inspo.selected && <Feedback {...action} />}
    {canFollow && adding && <Panel title="Join an Inspo Group">
      <JoinGroup inspo={inspo} onJoined={() => setAdding(false)} />
    </Panel>}
    {read.data && (read.data.followed.length === 0 ? <Empty icon={UsersRound}
      title={canFollow ? 'Join your first Inspo Group' : 'No Inspo Groups yet'}
      description={canFollow ? 'Add a creator’s Instagram handle to see their new videos on Home.' : undefined} /> :
      <List>
        {read.data.followed.map((group, index) => <GroupRow key={group.handle} group={group}
          home={read.data?.homeGroup === group.handle} separated={index > 0} onOpen={() => inspo.open(group.handle)} />)}
      </List>)}
    <SelectedGroup inspo={inspo} canFollow={canFollow} />
  </>;
}

function CreatorAvatar({ group, size = 48 }: { group: Pick<CreatorGroup, 'handle' | 'avatar'>; size?: number }) {
  const [failed, setFailed] = useState(false);
  const round = { width: size, height: size, borderRadius: size / 2 };
  return <View aria-hidden style={round} className="shrink-0 items-center justify-center">
    <Avatar name={group.handle} size={size} />
    {group.avatar && !failed && <Image source={{ uri: group.avatar }} onError={() => setFailed(true)} style={[StyleSheet.absoluteFill, round]} />}
  </View>;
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
    <Pressable disabled={!onOpenGroup} onPress={onOpenGroup} accessibilityRole={onOpenGroup ? 'button' : undefined}
      accessibilityHint={onOpenGroup ? 'Opens Inspo Group' : undefined} style={({ pressed }) => [styles.postHead, pressed && styles.pressedDim]}>
      <CreatorAvatar group={group} size={40} />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} style={styles.postWho}>@{group.handle}<Text style={styles.postWhen}>  {ago(post.publishedAt)}</Text></Text>
        {!!group.knownFor && <Text numberOfLines={1} style={styles.postMeta}>{group.knownFor}</Text>}
      </View>
      {thisWeek > 1 && <Text style={styles.postCount}>{thisWeek} this week</Text>}
    </Pressable>
    <InstagramVideo post={post} poster={group.avatar} title={activityTitle(activity)} playing={inspo.playing === key}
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
    onPress={() => setExpanded(value => !value)} style={styles.take}>
    <StanleyFace size={26} />
    <View className="min-w-0 flex-1 gap-1">
      <Text style={styles.takeText} numberOfLines={long && !expanded ? 3 : undefined}>
        <Text style={styles.takeName}>Stanley </Text>
        {preview.status === 'ready' ? preview.text : 'is watching it and writing a description…'}
      </Text>
      {long && <Text style={styles.more}>{expanded ? 'Show less' : 'Read more'}</Text>}
    </View>
  </Pressable>;
}

function SelectedGroup({ inspo, canFollow }: { inspo: Inspo; canFollow: boolean }) {
  const { navigate } = useRuntime();
  const reduceMotion = useReducedMotion();
  const { read, action, follow, selected, setSelected } = inspo;
  const [board, setBoard] = useState(false);
  const group = read.data?.followed.find(item => item.handle === selected);
  if (!group) return null;
  const home = read.data?.homeGroup === group.handle;
  const videos = groupVideos(group);
  const close = () => { setSelected(undefined); inspo.setPlaying(undefined); setBoard(false); };

  return <Modal visible animationType={reduceMotion ? 'fade' : 'slide'} presentationStyle="pageSheet"
    allowSwipeDismissal onRequestClose={close}>
    <SafeAreaView style={[styles.grow, { backgroundColor: stan.page }]} edges={['top', 'left', 'right', 'bottom']} accessibilityViewIsModal>
      <View style={styles.grabber} />
      <View style={styles.sheetHeader} className="flex-row items-center gap-3 px-5 py-3">
        <CreatorAvatar group={group} />
        <View className="min-w-0 flex-1">
          <Typography type="h3" accessibilityRole="header" numberOfLines={1}>@{group.handle}</Typography>
          <Copy as="small">{[group.knownFor, home && 'Your home group'].filter(Boolean).join(' · ') || 'Inspo Group'}</Copy>
        </View>
        <HeroButton variant="secondary" isIconOnly className="size-11" animation={buttonFeedback}
          accessibilityLabel="Close Inspo Group" onPress={close}>
          <X size={20} color={stan.accent} aria-hidden />
        </HeroButton>
      </View>
      {board ? <GroupBoard handle={group.handle} onBack={() => setBoard(false)} />
      : <ScrollView contentContainerClassName="gap-3 px-5 pb-6 pt-4">
        {canFollow && <Pressable accessibilityRole="button" accessibilityHint="Opens this week’s leaderboard"
          onPress={() => { inspo.setPlaying(undefined); setBoard(true); }} unstable_pressDelay={130}
          style={({ pressed }) => [styles.smooth, pressed && styles.rowPressed]}
          className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3">
          <View style={styles.matchIcon}><Trophy size={20} color={stan.accent} aria-hidden /></View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Typography weight="semibold">Weekly leaderboard</Typography>
            <Typography type="body-sm" color="muted">Post in the group and meet up in person to earn XP.</Typography>
          </View>
          <ChevronRight size={16} color={stan.faint} aria-hidden />
        </Pressable>}
        {populating(group) && <View className="gap-1">
          <StanleyThinking label="Populating Inspo Group" />
          <Copy className="muted">{populatingStatus(group)}…</Copy>
        </View>}
        {videos.length === 0 && group.mediaStatus !== 'pending' && <Copy className="muted">{unavailableVideos(group)}</Copy>}
        {videos.length > 0 && group.mediaStatus === 'unavailable' && <Copy className="muted">Showing the last available videos.</Copy>}
        {videos.map(post => <ActivityCard key={post.id} activity={{ group, post }} inspo={inspo} />)}
        <Block className="actions">
          {home && <Button tone="secondary" onClick={() => { close(); navigate('/circle'); }}>View your group</Button>}
          <SourceLink url={`https://www.instagram.com/${group.handle}/`}>Creator profile</SourceLink>
          {canFollow && !home && <Button tone="ghost" disabled={action.busy} onClick={async () => {
            if (await follow(group.handle, false)) close();
          }}>Leave Inspo Group</Button>}
        </Block>
        <Feedback busy={action.busy} error={action.error} />
      </ScrollView>}
    </SafeAreaView>
  </Modal>;
}

/** An Inspo Group's weekly leaderboard: post in the group or check in beside another member to earn XP. */
function GroupBoard({ handle, onBack }: { handle: string; onBack: () => void }) {
  const { request } = useRuntime();
  const read = useRead<GroupLeaderboard>(`/feed/leaderboard?handle=${encodeURIComponent(handle)}`);
  const action = useAction();
  const [draft, setDraft] = useState('');
  const [note, setNote] = useState('');
  const board = read.data;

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

  return <ScrollView contentContainerClassName="gap-4 px-5 pb-6 pt-3" keyboardShouldPersistTaps="handled"
    keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets>
    <Pressable accessibilityRole="button" accessibilityLabel="Back to videos" hitSlop={8} onPress={onBack}
      className="flex-row items-center gap-1 self-start active:opacity-70">
      <ChevronLeft size={18} color={stan.accent} aria-hidden />
      <Typography weight="semibold" className="text-accent">Videos</Typography>
    </Pressable>
    <View className="gap-1">
      <Typography type="h3" accessibilityRole="header">This week’s leaderboard</Typography>
      <Typography type="body-sm" color="muted">
        +{groupXp.post} XP for each of your first {groupXp.dailyPosts} posts a day. +{groupXp.meetup} XP each when you meet a
        group member in person.{board ? ` Resets ${shortDate.format(Date.parse(board.resetsAt))}.` : ''}
      </Typography>
    </View>
    {!!read.error && <ReadError error={read.error} retry={read.refresh} />}
    {!read.error && !board && <Loading />}
    {board && (board.entries.length === 0
      ? <Typography color="muted">No XP yet this week. Post or meet up to take first place.</Typography>
      : <List>
        {board.entries.map((entry, index) => <View key={entry.userId}>
          {index > 0 && <View style={[styles.rowDivider, styles.boardDivider]} />}
          <View className="flex-row items-center gap-3 px-4 py-3" accessible
            accessibilityLabel={`${index + 1}. ${entry.name}, ${entry.xp} XP`}>
            <Typography weight="semibold" color="muted" className="min-w-6 text-center" style={styles.figures}>{index + 1}</Typography>
            <Avatar name={entry.name} />
            <View className="min-w-0 flex-1 gap-0.5">
              <Typography weight="semibold" numberOfLines={1}>{entry.name}{entry.userId === board.me ? ' (you)' : ''}</Typography>
              <Typography type="body-sm" color="muted" numberOfLines={1}>
                {[entry.posts && `${entry.posts} post${entry.posts > 1 ? 's' : ''}`,
                  entry.meetups && `${entry.meetups} meetup${entry.meetups > 1 ? 's' : ''}`].filter(Boolean).join(' · ')}
              </Typography>
            </View>
            <Typography weight="semibold" style={styles.figures}>{entry.xp} XP</Typography>
          </View>
        </View>)}
      </List>)}
    <View className="gap-2">
      <Button disabled={action.busy} onClick={() => void checkIn()}>Check in at a meetup</Button>
      <Typography type="body-sm" color="muted">
        {note || `When two members check in within ${groupXp.metres} m of each other, your locations verify the meetup. A location is deleted after ${groupXp.minutes} minutes.`}
      </Typography>
    </View>
    <View className="gap-2">
      <HeroInput value={draft} onChangeText={setDraft} placeholder={`Post to the @${handle} group`} maxLength={500} multiline
        accessibilityLabel="Post" variant="primary" className="max-h-32 py-3 focus:border-accent ios:focus:outline-transparent" />
      <Button tone="secondary" disabled={action.busy || !draft.trim()} onClick={() => void post()}>Post</Button>
    </View>
    <Feedback busy={action.busy} error={action.error} />
    {board?.posts.map(item => <View key={item.id} style={styles.smooth} className="gap-1 rounded-2xl border border-border bg-surface px-4 py-3">
      <View className="flex-row items-baseline justify-between gap-2">
        <Typography weight="semibold" numberOfLines={1} className="min-w-0 flex-1">{item.name}</Typography>
        <Typography type="body-xs" color="muted">{item.xp ? `+${item.xp} XP · ` : ''}{postedAt(item.createdAt)}</Typography>
      </View>
      <Typography>{item.text}</Typography>
    </View>)}
  </ScrollView>;
}

export function InboxPage({ me, active }: { me: Me; active: boolean }) {
  const read = useRead<Inbox>(active ? '/inbox' : null);
  const matches = read.data?.matches ?? [];
  return <>
    <PageHeading title="Inbox" description="Your introductions and conversations." />
    {read.error ? <ReadError error={read.error} retry={read.refresh} /> : !read.data ? <Loading /> :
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
