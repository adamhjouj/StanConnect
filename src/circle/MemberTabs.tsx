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
import { Image, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type ScrollViewProps } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { groupXp, type CreatorFeed, type CreatorGroup, type CreatorPost, type GroupCheckin, type GroupLeaderboard, type Inbox,
  type NetworkActivityFeed } from '../../web/lib/contracts/feed';
import type { ContactEdges } from '../../web/lib/contracts/contacts';
import type { Me } from '../../web/lib/contracts/member';
import type { MessagePage, MessagePartner, RoundMessage } from '../../web/lib/contracts/round';
import { useMapInsets } from '../creator-map/insets';
import { findPerson, type WebPerson } from '../creator-map/people';
import { ConnectTitle } from '../ui/BrandLockup';
import { Block, Copy, Disclosure } from '../ui/Content';
import { pageVisible } from '../ui/environment';
import { InstagramVideo } from './InstagramVideo';
import { useMatchMessages } from './Rounds';
import { StanleyFace, StanleyThinking } from './Stanley';
import { askStanley, markStanleySeen, stanleyCity, StanleyButton, useStanley } from './StanleyChat';
import { Field, Form, Input } from '../ui/Form';
import { Avatar, Button, Empty, Feedback, Link, LinkButton, Loading, NotFound, PageHeading, Panel, ReadError, SourceLink } from '../ui/Kit';
import { ArrowRight, Bell, ChevronLeft, ChevronRight, Clapperboard, Coffee, Inbox as InboxIcon, MapPin, MessagesSquare, Plus, RefreshCw, Search, SendHorizontal, Trophy, UsersRound, X, type LucideIcon } from '../ui/icons';
import { Ellipsis } from '../ui/icons';
import { buttonFeedback } from '../ui/nativeMotion';
import { dateOnly, requestUuid, stringValue, titleCase, TORONTO, useAction, useRead, useRuntime } from './runtime';

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TORONTO });
const shortDate = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', timeZone: TORONTO });
const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TORONTO });
const styles = StyleSheet.create({
  // Every list row: a 48 avatar, 12 to the text, and a divider that starts where the text does.
  row: { minHeight: 72, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowPressed: { backgroundColor: '#f1f1f3' },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  unread: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#5141ca' },
  figures: { fontVariant: ['tabular-nums'] },
  listHeader: { minHeight: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  matchIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f1f1f3' },
  rowDivider: { height: StyleSheet.hairlineWidth, marginLeft: 76, backgroundColor: '#e6e6e9' },
  // A leaderboard row has its rank before the avatar: 16 + 24 + 12 + 48 + 12.
  boardDivider: { marginLeft: 112 },
  sheetHeader: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e6e6e9' },
  fill: { flex: 1 },
  page: { flex: 1, backgroundColor: '#fff' },
  topBar: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e6e6e9' },
  topSide: { flexDirection: 'row', gap: 8 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  // Without Liquid Glass, a white disc stands in.
  roundFrosted: { backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: '#dcdce0',
    boxShadow: '0 1px 3px rgba(20, 38, 88, 0.1)' },
  roundPressed: { backgroundColor: '#f1f1f3' },
  badge: { position: 'absolute', top: -5, right: -5, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#e5484d', borderWidth: 2, borderColor: '#fff' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  bubble: { maxWidth: '80%', borderRadius: 18, borderCurve: 'continuous', paddingHorizontal: 14, paddingVertical: 9 },
  // iOS rounds its cards with a continuous curve; a class can't ask for one.
  smooth: { borderCurve: 'continuous' },
  dimmed: { opacity: 0.5 },
  ownBubble: { alignSelf: 'flex-end', backgroundColor: '#5141ca', borderBottomRightRadius: 6 },
  theirBubble: { alignSelf: 'flex-start', backgroundColor: '#f1f1f3', borderBottomLeftRadius: 6 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#e6e6e9' },
  pill: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#5141ca' },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#5141ca' },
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
  return <RefreshControl tintColor="#625d72" refreshing={pulled === settled}
    onRefresh={() => { setPulled(settled); refresh(); }} />;
}

/** Spins from the tap until the read lands, on the same signal as `usePullRefresh`. */
function RefreshButton({ settled, onPress }: { settled: unknown; onPress: () => void }) {
  const [pressed, setPressed] = useState<unknown>(notPulled);
  const refreshing = pressed === settled;
  return <HeroButton variant="ghost" isIconOnly className="size-11" animation={buttonFeedback}
    accessibilityLabel="Refresh" accessibilityState={{ busy: refreshing }} onPress={() => { setPressed(settled); onPress(); }}>
    {refreshing ? <Spinner size="sm" color="#625d72" /> : <RefreshCw size={18} color="#625d72" aria-hidden />}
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
            title={<><Typography weight="semibold">{notice.actor}</Typography> {notice.action}</>} />;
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

  return <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
    <View style={styles.topBar}>
      <View style={styles.topSide}>
        <RoundButton label="New Inspo Group" icon={Plus} disabled={!canFollow} onPress={() => navigate('/feed/new-group')} />
        <RoundButton label="Search Inspo Groups" icon={Search} onPress={() => navigate('/feed/search')} />
      </View>
      <ConnectTitle />
      <View style={styles.topSide}>
        <RoundButton label="Messages" icon={MessagesSquare} onPress={() => navigate('/feed/messages')} />
        <RoundButton label={unread ? `Notifications, ${unread} new` : 'Notifications'} icon={Bell}
          onPress={() => navigate('/feed/notifications')}>
          {unread > 0 && <View style={styles.badge} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={styles.badgeText} allowFontScaling={false}>{unread > 9 ? '9+' : unread}</Text>
          </View>}
        </RoundButton>
      </View>
    </View>
    {/* Like Strava's feed: white full-width sections on a gray page, so the gaps read as thick dividers. */}
    <ScrollView className="flex-1 bg-surface-secondary" contentInsetAdjustmentBehavior="automatic" automaticallyAdjustsScrollIndicatorInsets
      contentContainerClassName="mx-auto w-full max-w-2xl gap-2 pb-8"
      refreshControl={pull}>
      <View className="gap-[18px] bg-surface px-5 pb-6 pt-4">
        {canFollow && <View className="gap-5">
          <View className="flex-row items-center justify-between">
            <Typography weight="bold" accessibilityRole="header">Your week</Typography>
            <Pressable accessibilityRole="link" hitSlop={12} onPress={() => navigate('/rounds')} className="active:opacity-60">
              <Typography type="body-sm" weight="bold" className="text-accent">View round</Typography>
            </Pressable>
          </View>
          <View className="flex-row items-center gap-4">
            <View className="items-center gap-1" aria-hidden>
              <View style={styles.matchIcon}><Coffee size={22} color="#5141ca" /></View>
              <Typography type="body-sm" weight="semibold" color="muted">Coffee</Typography>
            </View>
            <Typography color="muted" className="min-w-0 flex-1">Meet a creator for coffee this week.</Typography>
            <PressableFeedback animation={buttonFeedback} accessibilityRole="button" onPress={() => navigate('/rounds')} style={styles.pill}>
              <Typography type="body-sm" weight="bold" className="text-accent-foreground">Find a match</Typography>
            </PressableFeedback>
          </View>
        </View>}
        {!!me.instagramHandle && <StanleyButton />}
        {!!read.error && <ReadError error={read.error} retry={read.refresh} />}
        {!read.error && !read.data && <Loading />}
        {filling.length > 0 && <View style={styles.smooth} className="gap-1 overflow-hidden rounded-2xl border border-border bg-surface px-4 pb-2 pt-2">
          <StanleyThinking label={filling.length === 1 ? 'Populating your Inspo Group' : `Populating ${filling.length} Inspo Groups`} />
          {filling.map(group => <Pressable key={group.handle} accessibilityRole="button" accessibilityHint="Opens Inspo Group"
            onPress={() => inspo.open(group.handle)} className="min-h-14 flex-row items-center gap-3 active:opacity-70">
            <CreatorAvatar group={group} />
            <View className="min-w-0 flex-1 gap-0.5">
              <Typography weight="semibold" numberOfLines={1}>@{group.handle}</Typography>
              <Typography type="body-sm" color="muted" numberOfLines={1}>{populatingStatus(group)}…</Typography>
            </View>
          </Pressable>)}
        </View>}
        {read.data && (read.data.followed.length === 0 ? <Empty icon={UsersRound} title="No Inspo Groups yet"
          description={canFollow ? 'Join a creator’s Inspo Group to see their new videos here.' : undefined}>
          {canFollow && <LinkButton to="/feed/new-group">Join an Inspo Group</LinkButton>}
        </Empty> : activities.length === 0 && filling.length === 0 && <Empty icon={Clapperboard} title="No new videos yet"
          description="When creators in your Inspo Groups post a video, it shows up here." />)}
      </View>
      {activities.map(activity => <ActivityCard key={`${activity.group.handle}:${activity.post.id}`}
        activity={activity} inspo={inspo} onOpenGroup={() => inspo.open(activity.group.handle)} />)}
    </ScrollView>
    <SelectedGroup inspo={inspo} canFollow={canFollow} />
  </SafeAreaView>;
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
      <CreatorAvatar group={{ handle: name, avatar }} />
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-start gap-2">
          <Typography numberOfLines={2} className="min-w-0 flex-1">{title}</Typography>
          <View style={styles.rowMeta}>
            {pin && <MapPin size={13} color="#625d72" aria-hidden />}
            {!!meta && <Typography type="body-xs" color="muted" style={styles.figures}>{meta}</Typography>}
            {unread && <View style={styles.unread} />}
          </View>
        </View>
        {!!detail && <Typography type="body-sm" color={accent ? 'default' : 'muted'} className={accent ? 'text-accent' : undefined}
          numberOfLines={2}>{detail}</Typography>}
      </View>
    </Pressable>
  </>;
}

/** The surface a list of rows sits on. */
function List({ children }: { children: ReactNode }) {
  return <View role="list" style={styles.smooth} className="overflow-hidden rounded-2xl border border-border bg-surface">{children}</View>;
}

function Pushed({ title, padded = true, children }: { title: string; padded?: boolean; children: ReactNode }) {
  return <>
    <Stack.Screen options={{ title }} />
    <ScrollView className="flex-1" contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled"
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
        <Icon size={21} color="#142658" strokeWidth={2.2} aria-hidden />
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
    {!!read.data?.discover.length && <Disclosure title="Other Inspo Groups">
      {read.data.discover.map(handle => <Block key={handle} className="spread">
        <Copy>@{handle}</Copy>
        <Button tone="secondary" disabled={action.busy} onClick={async () => {
          if (await follow(handle, true)) onJoined();
        }}>Join @{handle}</Button>
      </Block>)}
    </Disclosure>}
  </>;
}

function NewGroupScreen({ active }: { active: boolean }) {
  const { navigate } = useRuntime();
  const inspo = useInspo(active);
  return <Pushed title="New Inspo Group">
    <Typography color="muted">Each group follows one creator. Stanley pulls their latest videos into your Home feed.</Typography>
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
    <Pushed title="Search">
      <HeroInput value={query} onChangeText={setQuery} placeholder="Search your Inspo Groups" autoCapitalize="none"
        autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" accessibilityLabel="Search your Inspo Groups"
        onSubmitEditing={() => { if (results[0]) inspo.open(results[0].handle); }} variant="primary" className="focus:border-accent ios:focus:outline-transparent" />
      {!!inspo.read.error && <ReadError error={inspo.read.error} retry={inspo.read.refresh} />}
      {!inspo.read.error && !inspo.read.data ? <Loading /> : groups.length === 0 ? <Empty icon={UsersRound} title="No Inspo Groups yet"
        description="Join a creator’s Inspo Group, then search it here.">
        {canFollow && <LinkButton to="/feed/new-group">Join an Inspo Group</LinkButton>}
      </Empty> : results.length === 0 ? <Typography color="muted" className="text-center">No Inspo Groups match “{query.trim()}”.</Typography>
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
  return <Pushed title="Messages">
    {inbox.error ? <ReadError error={inbox.error} retry={inbox.refresh} />
      : !conversations ? <Loading /> : !conversations.length ? <Empty icon={MessagesSquare}
        title="No conversations yet" description="When you accept an introduction, you can message that creator here." />
      : <List>{conversations.map(({ match, last }, index) => <Row key={match.id} separated={index > 0} name={partnerName(match)}
        title={<Typography weight="semibold">{partnerName(match)}</Typography>} meta={last ? ago(last.createdAt) : undefined}
        detail={last ? `${last.authorId === me.userId ? 'You: ' : ''}${last.text}` : 'Say hello'}
        hint="Opens chat" onPress={() => navigate(`/feed/messages/${match.id}`)} />)}</List>}
  </Pushed>;
}

function ChatScreen({ me, matchId }: { me: Me; matchId: string }) {
  const { navigate } = useRuntime();
  const profile = useRead<MessagePartner>(`/matches/${matchId}/partner`);
  const inbox = useRead<Inbox>(profile.error ? '/inbox' : null);
  const match = inbox.data?.matches.find(item => item.id === matchId);
  const name = profile.data?.name ?? match?.partnerName ?? 'A creator';
  const title = profile.data || match ? name : 'Messages';
  // The server reports whether this thread accepts new messages.
  const { messages, error, loaded, canSend, retry, send, action } = useMatchMessages(matchId, true);
  const [draft, setDraft] = useState('');
  const [offset, setOffset] = useState(0);
  const box = useRef<ComponentRef<typeof View>>(null);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  useLatestInView(list);
  const submit = async () => {
    const text = draft.trim();
    if (text && await send(text)) setDraft(current => current.trim() === text ? '' : current);
  };
  return <SafeAreaView style={styles.fill} edges={['top', 'bottom']}>
    <Stack.Screen options={{ title, headerShown: false }} />
    <View style={styles.topBar}>
      <RoundButton label="Go back" icon={ChevronLeft}
        onPress={() => { if (router.canGoBack()) router.back(); else navigate('/feed/messages', true); }} />
      {(profile.data || match) && <CreatorAvatar group={{ handle: name, avatar: profile.data?.avatar }} />}
      <View className="min-w-0 flex-1">
        <Typography accessibilityRole="header" weight="bold" numberOfLines={1}>{title}</Typography>
        {!!profile.data?.handle && <Typography type="body-sm" color="muted" numberOfLines={1}>@{profile.data.handle}</Typography>}
      </View>
    </View>
    {/* KeyboardAvoidingView measures against the window, below the conversation header. */}
    <View ref={box} className="flex-1" onLayout={() => box.current?.measureInWindow((_x, y) => setOffset(y))}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={offset}>
        <ScrollView ref={list} className="flex-1" contentContainerClassName="gap-1.5 px-4 py-4" keyboardDismissMode="interactive"
          accessibilityLabel={`Messages with ${name}`} onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}>
          {!loaded && !error && <Loading />}
          {error && <View className="gap-2"><Feedback error={error} /><Button tone="secondary" onClick={retry}>Retry messages</Button></View>}
          {loaded && !messages.length && <Typography color="muted" className="py-6 text-center">Say hello to {name}.</Typography>}
          {messages.map((message, index) => {
            const own = message.authorId === me.userId;
            const previous = messages[index - 1];
            const stamp = !previous || Date.parse(message.createdAt) - Date.parse(previous.createdAt) > 30 * 60_000;
            return <View key={message.id} className="gap-1.5">
              {stamp && <Typography type="body-xs" color="muted" className="mt-2 text-center">{postedAt(message.createdAt)}</Typography>}
              <View accessible style={[styles.bubble, own ? styles.ownBubble : styles.theirBubble]}
                accessibilityLabel={`${own ? 'You' : name}: ${message.text}`}>
                <Typography style={own ? { color: '#fff' } : undefined}>{message.text}</Typography>
              </View>
            </View>;
          })}
        </ScrollView>
        {action.error ? <View className="px-4 pb-2"><Feedback error={action.error} /></View> : null}
        {loaded && (canSend ? <View style={styles.composer}>
          <View className="min-w-0 flex-1">
            <HeroInput value={draft} onChangeText={setDraft} placeholder={`Message ${name}`} maxLength={1000} multiline
              accessibilityLabel="Message" variant="primary" className="max-h-32 py-3 focus:border-accent ios:focus:outline-transparent" />
          </View>
          <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel="Send"
            isDisabled={action.busy || !draft.trim()} onPress={submit} style={[styles.send, (action.busy || !draft.trim()) && styles.dimmed]}>
            <SendHorizontal size={19} color="#fff" aria-hidden />
          </PressableFeedback>
        </View> : <Typography type="body-sm" color="muted" className="px-5 py-3 text-center">
          Messaging is closed for this introduction.
        </Typography>)}
      </KeyboardAvoidingView>
    </View>
  </SafeAreaView>;
}

function StanleyScreen({ me, active }: { me: Me; active: boolean }) {
  const { notes, asks } = useStanley();
  const [draft, setDraft] = useState('');
  const [offset, setOffset] = useState(0);
  const box = useRef<ComponentRef<typeof View>>(null);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  useLatestInView(list);
  const answering = asks.some(item => item.input.kind === 'chat');
  useEffect(() => { if (active) markStanleySeen(); }, [active, notes.length]);
  const submit = () => {
    const message = draft.trim();
    if (!message || answering) return;
    setDraft('');
    void askStanley(me.userId, { kind: 'chat', message, city: stanleyCity(),
      history: notes.slice(-6).map(item => ({ from: item.from, text: item.text.slice(0, 600) })) }, message);
  };
  return <SafeAreaView style={styles.fill} edges={['bottom']}>
    <Stack.Screen options={{ title: 'Stanley', headerTransparent: false }} />
    <View ref={box} className="flex-1" onLayout={() => box.current?.measureInWindow((_x, y) => setOffset(y))}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={offset}>
        <ScrollView ref={list} className="flex-1" contentContainerClassName="gap-1.5 px-4 py-4" keyboardDismissMode="interactive"
          accessibilityLabel="Messages with Stanley" onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}>
          <View className="items-center gap-2 py-4">
            <StanleyFace />
            <Typography type="body-sm" color="muted" className="text-center">
              Stanley reads your posts to find creators worth meeting. Ask about your content, your profile or who to meet.
            </Typography>
          </View>
          {notes.map(item => <View key={item.id} accessible style={[styles.bubble, item.from === 'me' ? styles.ownBubble : styles.theirBubble]}
            accessibilityLabel={`${item.from === 'me' ? 'You' : 'Stanley'}: ${item.text}`}>
            <Typography style={item.from === 'me' ? { color: '#fff' } : undefined}>{item.text}</Typography>
          </View>)}
          {asks.length > 0 && <StanleyThinking label={answering ? 'Thinking' : 'Working on it'} />}
        </ScrollView>
        <View style={styles.composer}>
          <View className="min-w-0 flex-1">
            <HeroInput value={draft} onChangeText={setDraft} placeholder="Message Stanley" maxLength={1000} multiline
              accessibilityLabel="Message" variant="primary" className="max-h-32 py-3 focus:border-accent ios:focus:outline-transparent" />
          </View>
          <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel="Send"
            isDisabled={answering || !draft.trim()} onPress={submit} style={[styles.send, (answering || !draft.trim()) && styles.dimmed]}>
            <SendHorizontal size={19} color="#fff" aria-hidden />
          </PressableFeedback>
        </View>
      </KeyboardAvoidingView>
    </View>
  </SafeAreaView>;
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
  return <>
    <Pushed title="Notifications">
      {!notices.length ? error ? <ReadError error={error} retry={refresh} /> : loading ? <Loading /> : <Empty icon={Bell} title="No notifications yet"
        description="Introductions, messages and new videos from your Inspo Groups show up here." />
        : <List>{notices.map((notice, index) => <Row key={notice.id} separated={index > 0} name={notice.name} avatar={notice.avatar}
          title={<><Typography weight="semibold">{notice.actor}</Typography> {notice.action}</>} detail={notice.body}
          meta={ago(notice.at)} unread={seen !== undefined && Date.parse(notice.at) > seen}
          label={`${notice.actor} ${notice.action}. ${notice.body}`} onPress={notice.open} />)}</List>}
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
            {adding ? <X size={21} color="#5141ca" aria-hidden /> : <Plus size={23} color="#5141ca" aria-hidden />}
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

function CreatorAvatar({ group }: { group: Pick<CreatorGroup, 'handle' | 'avatar'> }) {
  return <View aria-hidden className="relative size-12 shrink-0 items-center justify-center">
    <Avatar name={group.handle} />
    {group.avatar && <Image source={{ uri: group.avatar }} className="absolute inset-0 size-12 rounded-full" />}
  </View>;
}

function GroupRow({ group, home, separated, onOpen }: { group: CreatorGroup; home: boolean; separated: boolean; onOpen: () => void }) {
  const latest = groupVideos(group)[0];
  const filling = populating(group);
  const knownFor = filling ? `Populating Inspo Group · ${populatingStatus(group)}…`
    : group.knownFor ?? (home ? 'Your home group' : 'Inspo Group');
  return <Row separated={separated} name={group.handle} avatar={group.avatar} accent={filling} detail={knownFor}
    title={<Typography weight="semibold">@{group.handle}</Typography>} meta={latest ? ago(latest.publishedAt) : undefined}
    label={`@${group.handle}. ${knownFor}`} hint="Opens Inspo Group" testID={`inspo-row-${group.handle}`} onPress={onOpen} />;
}

const postedThisWeek = (videos: CreatorPost[]) =>
  videos.filter(video => Date.now() - Date.parse(video.publishedAt) < 7 * 86_400_000).length;

function ActivityCard({ activity, inspo, onOpenGroup }: { activity: Activity; inspo: Inspo; onOpenGroup?: () => void }) {
  const { group, post } = activity;
  const key = `${group.handle}:${post.id}`;
  const videos = groupVideos(group);
  // Full-width in the Home feed; a bordered card inside a group's sheet.
  return <View style={styles.smooth} className={onOpenGroup ? 'bg-surface pt-5' : 'overflow-hidden rounded-2xl border border-border bg-surface pt-4'}>
    <View className="gap-4 px-5 pb-5">
      <Pressable disabled={!onOpenGroup} onPress={onOpenGroup} accessibilityRole={onOpenGroup ? 'button' : undefined}
        accessibilityHint={onOpenGroup ? 'Opens Inspo Group' : undefined} className="flex-row items-start gap-3 active:opacity-70">
        <CreatorAvatar group={group} />
        <View className="min-w-0 flex-1 gap-0.5">
          <Typography weight="bold" numberOfLines={1}>@{group.handle}</Typography>
          <Typography type="body-sm" color="muted" numberOfLines={1}>{postedAt(post.publishedAt)} · Instagram</Typography>
          {group.knownFor && <View className="flex-row items-center gap-1.5">
            <Clapperboard size={14} color="#625d72" aria-hidden />
            <Typography type="body-sm" color="muted" numberOfLines={1} className="min-w-0 flex-1">{group.knownFor}</Typography>
          </View>}
        </View>
        {onOpenGroup && <Ellipsis size={22} color="#625d72" aria-hidden />}
      </Pressable>
      <Typography weight="bold" numberOfLines={3} className="text-[23px] leading-7">{activityTitle(activity)}</Typography>
      <View className="flex-row gap-9">
        {[['Posted', ago(post.publishedAt)], ['This week', String(postedThisWeek(videos))], ['Videos', String(videos.length)]].map(([label, value]) =>
          <View key={label} className="gap-0.5">
            <Typography type="body-sm" color="muted">{label}</Typography>
            <Typography weight="bold" className="text-[20px] leading-6" style={styles.figures}>{value}</Typography>
          </View>)}
      </View>
      <StanleyDescription preview={post.preview} />
    </View>
    <InstagramVideo post={post} poster={group.avatar} playing={inspo.playing === key}
      onPlay={() => inspo.setPlaying(key)} onStop={() => inspo.setPlaying(undefined)} />
  </View>;
}

function StanleyDescription({ preview }: { preview: CreatorPost['preview'] }) {
  const [expanded, setExpanded] = useState(false);
  if (preview?.status !== 'pending' && preview?.status !== 'ready') return null;
  // ponytail: length heuristic for "Read more"; measure rendered lines if short texts get clipped.
  const long = preview.status === 'ready' && preview.text.length > 120;
  return <View style={styles.smooth} className="flex-row items-center gap-3 rounded-xl bg-surface-secondary p-3.5">
    <StanleyFace />
    <View className="min-w-0 flex-1 items-start gap-1">
      <Typography weight="bold">Stanley’s take</Typography>
      <Typography type="body-sm" color="muted" numberOfLines={long && !expanded ? 2 : undefined}>
        {preview.status === 'ready' ? preview.text : 'Stanley is writing a description…'}
      </Typography>
      {long && <Pressable accessibilityRole="button" hitSlop={12} onPress={() => setExpanded(value => !value)} className="active:opacity-60">
        <Typography type="body-sm" weight="semibold" className="text-accent">{expanded ? 'Show less' : 'Read more'}</Typography>
      </Pressable>}
    </View>
  </View>;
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
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']} accessibilityViewIsModal>
      <View style={styles.sheetHeader} className="flex-row items-center gap-3 px-5 py-3">
        <CreatorAvatar group={group} />
        <View className="min-w-0 flex-1">
          <Typography type="h3" accessibilityRole="header" numberOfLines={1}>@{group.handle}</Typography>
          <Copy as="small">{[group.knownFor, home && 'Your home group'].filter(Boolean).join(' · ') || 'Inspo Group'}</Copy>
        </View>
        <HeroButton variant="secondary" isIconOnly className="size-11" animation={buttonFeedback}
          accessibilityLabel="Close Inspo Group" onPress={close}>
          <X size={20} color="#5141ca" aria-hidden />
        </HeroButton>
      </View>
      {board ? <GroupBoard handle={group.handle} onBack={() => setBoard(false)} />
      : <ScrollView contentContainerClassName="gap-3 px-5 pb-6 pt-4">
        {canFollow && <Pressable accessibilityRole="button" accessibilityHint="Opens this week’s leaderboard"
          onPress={() => { inspo.setPlaying(undefined); setBoard(true); }} unstable_pressDelay={130}
          style={({ pressed }) => [styles.smooth, pressed && styles.rowPressed]}
          className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3">
          <View style={styles.matchIcon}><Trophy size={20} color="#5141ca" aria-hidden /></View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Typography weight="semibold">Weekly leaderboard</Typography>
            <Typography type="body-sm" color="muted">Post in the group and meet up in person to earn XP.</Typography>
          </View>
          <ChevronRight size={16} color="#c4c2cc" strokeWidth={2.5} aria-hidden />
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
      <ChevronLeft size={18} color="#5141ca" aria-hidden />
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
