import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button as HeroButton } from 'heroui-native/button';
import { Input as HeroInput } from 'heroui-native/input';
import { Typography } from 'heroui-native/text';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { CreatorFeed, CreatorGroup, CreatorPost, Inbox } from '../../web/lib/contracts/feed';
import type { Me } from '../../web/lib/contracts/member';
import type { MessagePage, RoundMessage } from '../../web/lib/contracts/round';
import { brandMark, brandTypeface } from '../ui/BrandLockup';
import { Block, Copy, Disclosure } from '../ui/Content';
import { InstagramVideo } from './InstagramVideo';
import { useMatchMessages } from './Rounds';
import { StanleyThinking } from './Stanley';
import { Field, Form, Input } from '../ui/Form';
import { Avatar, Button, Empty, Feedback, Link, LinkButton, Loading, PageHeading, Panel, ReadError, SourceLink } from '../ui/Kit';
import { ArrowRight, Bell, ChevronLeft, ChevronRight, Clapperboard, Coffee, Inbox as InboxIcon, MessagesSquare, Plus, RefreshCw, Search, SendHorizontal, UsersRound, X, type LucideIcon } from '../ui/icons';
import { buttonFeedback } from '../ui/nativeMotion';
import { dateOnly, stringValue, titleCase, TORONTO, useAction, useRead, useRuntime } from './runtime';

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TORONTO });
const shortDate = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', timeZone: TORONTO });
const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TORONTO });
const styles = StyleSheet.create({
  groupRow: { minHeight: 80, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  groupRowPressed: { backgroundColor: '#efebfa' },
  matchIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#efebfa' },
  rowDivider: { height: StyleSheet.hairlineWidth, marginLeft: 72, backgroundColor: '#e5e0ec' },
  page: { flex: 1, backgroundColor: '#faf9f5' },
  topBar: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e5e0ec' },
  topSide: { flexDirection: 'row', gap: 8 },
  lockup: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  mark: { width: 30, height: 30 },
  wordmark: { ...brandTypeface, flexShrink: 1, fontSize: 22, letterSpacing: -0.4, color: '#142658' },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#d9d3e4', boxShadow: '0 1px 3px rgba(20, 38, 88, 0.1)' },
  roundPressed: { backgroundColor: '#efebfa' },
  badge: { position: 'absolute', top: -5, right: -5, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#e5484d', borderWidth: 2, borderColor: '#faf9f5' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  sheetTitle: { flex: 1, textAlign: 'center', fontSize: 18, fontWeight: '700', color: '#1d1b26' },
  bubble: { maxWidth: '80%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9 },
  ownBubble: { alignSelf: 'flex-end', backgroundColor: '#5141ca', borderBottomRightRadius: 6 },
  theirBubble: { alignSelf: 'flex-start', backgroundColor: '#efebfa', borderBottomLeftRadius: 6 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#e5e0ec' },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#5141ca' },
});

type Activity = { group: CreatorGroup; post: CreatorPost };
type InboxMatch = Inbox['matches'][number];
type Conversation = { match: InboxMatch; last: RoundMessage | null; canMessage: boolean };
type Notice = { id: string; at: string; title: string; body: string; name: string; avatar?: string | null; open: () => void };
type SheetKind = 'add' | 'search' | 'messages' | 'notifications';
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

function listTime(value: string) {
  const time = Date.parse(value);
  return dayKey.format(time) === dayKey.format(Date.now()) ? clock.format(time) : shortDate.format(time);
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

  const follow = (handle: string, following: boolean) =>
    action.mutate<CreatorFeed>('/feed/follow', 'PUT', { handle, following });
  const open = (handle: string) => { setPlaying(undefined); setSelected(handle); };
  return { read, action, follow, selected, setSelected, open, playing, setPlaying };
}

type Inspo = ReturnType<typeof useInspo>;

function RefreshButton({ onPress }: { onPress: () => void }) {
  return <HeroButton variant="ghost" isIconOnly className="size-11" animation={buttonFeedback}
    accessibilityLabel="Refresh" onPress={onPress}>
    <RefreshCw size={18} color="#625d72" aria-hidden />
  </HeroButton>;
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

export function HomePage({ me, active }: { me: Me; active: boolean }) {
  const { navigate } = useRuntime();
  const inspo = useInspo(active);
  const { read } = inspo;
  const inbox = useRead<Inbox>(active ? '/inbox' : null);
  const conversations = useConversations(inbox.data);
  const [sheet, setSheet] = useState<{ kind: SheetKind; open: boolean }>({ kind: 'notifications', open: false });
  const [chat, setChat] = useState<Conversation>();
  const afterClose = useRef<() => void>(undefined);
  const [seen, setSeen] = useState<number>();
  useEffect(() => {
    AsyncStorage.getItem(seenKey).then(value => setSeen(Number(value) || 0), () => setSeen(0));
  }, []);

  const activities = (read.data?.followed ?? []).flatMap(group => groupVideos(group).map(post => ({ group, post })))
    .sort((first, second) => Date.parse(second.post.publishedAt) - Date.parse(first.post.publishedAt));
  const canFollow = me.membership?.status === 'admitted';
  const filling = read.data?.followed.filter(populating) ?? [];

  const openSheet = (kind: SheetKind) => {
    setChat(undefined);
    setSheet({ kind, open: true });
    if (kind !== 'notifications') return;
    const now = Date.now();
    setSeen(now);
    void AsyncStorage.setItem(seenKey, String(now)).catch(() => {});
  };
  const closeSheet = () => {
    setSheet(current => ({ ...current, open: false }));
    if (chat) inbox.refresh();
  };
  // iOS can't present another sheet while this one is still dismissing.
  const thenOpen = (next: () => void) => {
    closeSheet();
    if (Platform.OS === 'ios') afterClose.current = next;
    else next();
  };
  const openChat = (conversation: Conversation) => { setChat(conversation); setSheet({ kind: 'messages', open: true }); };

  const notices: Notice[] = [
    ...(inbox.data?.matches ?? []).filter(match => match.status === 'offered').map(match => ({
      id: `intro:${match.id}`, at: match.createdAt, name: partnerName(match), title: 'New introduction',
      body: `You’ve been introduced to ${partnerName(match)}. Respond to meet for coffee.`,
      open: () => thenOpen(() => navigate(`/matches/${match.id}`)),
    })),
    ...(conversations ?? []).flatMap(conversation => {
      const last = conversation.last;
      return last && last.authorId !== me.userId ? [{
        id: `message:${last.id}`, at: last.createdAt, name: partnerName(conversation.match),
        title: `New message from ${partnerName(conversation.match)}`, body: last.text, open: () => openChat(conversation),
      }] : [];
    }),
    ...activities.slice(0, 20).map(activity => ({
      id: `video:${activity.group.handle}:${activity.post.id}`, at: activity.post.publishedAt,
      name: activity.group.handle, avatar: activity.group.avatar,
      title: `New video from @${activity.group.handle}`, body: activityTitle(activity),
      open: () => thenOpen(() => inspo.open(activity.group.handle)),
    })),
  ].sort((first, second) => Date.parse(second.at) - Date.parse(first.at)).slice(0, 30);
  const unread = seen === undefined ? 0 : notices.filter(notice => Date.parse(notice.at) > seen).length;

  const titles: Record<SheetKind, string> = {
    add: 'New Inspo Group', search: 'Search', messages: chat ? partnerName(chat.match) : 'Messages', notifications: 'Notifications',
  };

  return <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
    <View style={styles.topBar}>
      <View style={styles.topSide}>
        <RoundButton label="New Inspo Group" icon={Plus} disabled={!canFollow} onPress={() => openSheet('add')} />
        <RoundButton label="Search Inspo Groups" icon={Search} onPress={() => openSheet('search')} />
      </View>
      <View style={styles.lockup} accessible accessibilityRole="header" accessibilityLabel="Stan Connect">
        <Image source={brandMark} style={styles.mark} />
        <Text style={styles.wordmark} numberOfLines={1} adjustsFontSizeToFit>CONNECT</Text>
      </View>
      <View style={styles.topSide}>
        <RoundButton label="Messages" icon={MessagesSquare} onPress={() => openSheet('messages')} />
        <RoundButton label={unread ? `Notifications, ${unread} new` : 'Notifications'} icon={Bell}
          onPress={() => openSheet('notifications')}>
          {unread > 0 && <View style={styles.badge} pointerEvents="none">
            <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
          </View>}
        </RoundButton>
      </View>
    </View>
    <ScrollView className="flex-1" contentInsetAdjustmentBehavior="automatic" automaticallyAdjustsScrollIndicatorInsets
      contentContainerClassName="mx-auto w-full max-w-2xl gap-[18px] px-5 pb-8 pt-5"
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => { read.refresh(); inbox.refresh(); }} />}>
      {!!me.circle?.isDemo && <Typography type="body-sm" color="muted">Isolated test circle · synthetic data</Typography>}
      {canFollow && <Link to="/rounds" className="panel">
        <View className="flex-row items-center gap-3">
          <View style={styles.matchIcon}><Coffee size={20} color="#5141ca" aria-hidden /></View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Typography weight="semibold">Find a match</Typography>
            <Typography type="body-sm" color="muted">See this week’s matching round.</Typography>
          </View>
        </View>
      </Link>}
      {!!read.error && <ReadError error={read.error} retry={read.refresh} />}
      {!read.error && !read.data && <Loading />}
      {filling.length > 0 && <View className="gap-1 overflow-hidden rounded-2xl border border-border bg-surface px-4 pb-2 pt-2">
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
        {canFollow && <Button onClick={() => openSheet('add')}>Join an Inspo Group</Button>}
      </Empty> : activities.length === 0 && filling.length === 0 ? <Empty icon={Clapperboard} title="No new videos yet"
        description="When creators in your Inspo Groups post a video, it shows up here." /> :
        <View className="gap-3">{activities.map(activity => <ActivityCard key={`${activity.group.handle}:${activity.post.id}`}
          activity={activity} inspo={inspo} onOpenGroup={() => inspo.open(activity.group.handle)} />)}</View>)}
    </ScrollView>
    <Sheet visible={sheet.open} title={titles[sheet.kind]} onClose={closeSheet}
      onBack={sheet.kind === 'messages' && chat ? () => { setChat(undefined); inbox.refresh(); } : undefined}
      onDismiss={() => { const next = afterClose.current; afterClose.current = undefined; next?.(); }}>
      {sheet.kind === 'add' && <ScrollView contentContainerClassName="gap-4 px-5 pb-6 pt-4" keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets>
        <Typography color="muted">Each group follows one creator. Stanley pulls their latest videos into your Home feed.</Typography>
        <JoinGroup inspo={inspo} onJoined={closeSheet} />
        <Feedback busy={inspo.action.busy} error={inspo.action.error} />
      </ScrollView>}
      {sheet.kind === 'search' && <GroupSearch groups={read.data?.followed ?? []} homeGroup={read.data?.homeGroup ?? null}
        onPick={handle => thenOpen(() => inspo.open(handle))} onAdd={canFollow ? () => openSheet('add') : undefined} />}
      {sheet.kind === 'messages' && (chat ? <Chat key={chat.match.id} conversation={chat} me={me} />
        : <Conversations conversations={conversations} inbox={inbox} me={me} onOpen={setChat} />)}
      {sheet.kind === 'notifications' && <Notifications notices={notices} loading={!inbox.data || !read.data} />}
    </Sheet>
    <SelectedGroup inspo={inspo} canFollow={canFollow} />
  </SafeAreaView>;
}

function RoundButton({ label, icon: Icon, onPress, disabled, children }: {
  label: string; icon: LucideIcon; onPress: () => void; disabled?: boolean; children?: ReactNode;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled}
    onPress={onPress} style={({ pressed }) => [styles.round, pressed && styles.roundPressed, disabled && { opacity: 0.4 }]}>
    <Icon size={21} color="#142658" strokeWidth={2.2} aria-hidden />
    {children}
  </Pressable>;
}

function Sheet({ visible, title, onClose, onBack, onDismiss, children }: {
  visible: boolean; title: string; onClose: () => void; onBack?: () => void; onDismiss: () => void; children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  return <Modal visible={visible} animationType={reduceMotion ? 'fade' : 'slide'} presentationStyle="pageSheet"
    allowSwipeDismissal onRequestClose={onClose} onDismiss={onDismiss}>
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']} accessibilityViewIsModal>
      <View className="flex-row items-center gap-3 px-4 py-3">
        <RoundButton label={onBack ? 'Back to messages' : 'Close'} icon={ChevronLeft} onPress={onBack ?? onClose} />
        <Text style={styles.sheetTitle} accessibilityRole="header" numberOfLines={1}>{title}</Text>
        <View className="size-11" />
      </View>
      {children}
    </SafeAreaView>
  </Modal>;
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
      <Field label="Creator’s Instagram handle"><Input name="handle" placeholder="@creator" required maxLength={100} /></Field>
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

function GroupSearch({ groups, homeGroup, onPick, onAdd }: {
  groups: CreatorGroup[]; homeGroup: string | null; onPick: (handle: string) => void; onAdd?: () => void;
}) {
  const [query, setQuery] = useState('');
  const term = query.trim().replace(/^@/, '').toLowerCase();
  const results = groups.filter(group => group.handle.toLowerCase().includes(term) || group.knownFor?.toLowerCase().includes(term));
  return <ScrollView contentContainerClassName="gap-4 px-5 pb-6 pt-1" keyboardShouldPersistTaps="handled"
    keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets>
    <HeroInput value={query} onChangeText={setQuery} placeholder="Search your Inspo Groups" autoFocus autoCapitalize="none"
      autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" accessibilityLabel="Search your Inspo Groups"
      onSubmitEditing={() => { if (results[0]) onPick(results[0].handle); }} variant="primary" className="focus:border-accent" />
    {groups.length === 0 ? <Empty icon={UsersRound} title="No Inspo Groups yet"
      description="Join a creator’s Inspo Group, then search it here.">
      {onAdd && <Button onClick={onAdd}>Join an Inspo Group</Button>}
    </Empty> : results.length === 0 ? <Typography color="muted" className="text-center">No Inspo Groups match “{query.trim()}”.</Typography>
      : <View role="list" className="overflow-hidden rounded-2xl border border-border bg-surface">
        {results.map((group, index) => <GroupRow key={group.handle} group={group} home={homeGroup === group.handle}
          separated={index > 0} onOpen={() => onPick(group.handle)} />)}
      </View>}
  </ScrollView>;
}

function Conversations({ conversations, inbox, me, onOpen }: {
  conversations?: Conversation[]; inbox: ReturnType<typeof useRead<Inbox>>; me: Me; onOpen: (conversation: Conversation) => void;
}) {
  if (inbox.error) return <View className="px-5"><ReadError error={inbox.error} retry={inbox.refresh} /></View>;
  if (!conversations) return <Loading />;
  if (!conversations.length) return <View className="px-5"><Empty icon={MessagesSquare} title="No conversations yet"
    description="When you accept an introduction, you can message that creator here." /></View>;
  return <ScrollView contentContainerClassName="pb-6">
    {conversations.map((conversation, index) => {
      const { match, last } = conversation;
      return <View key={match.id}>
        {index > 0 && <View style={styles.rowDivider} />}
        <Pressable accessibilityRole="button" accessibilityHint="Opens chat" onPress={() => onOpen(conversation)}
          style={({ pressed }) => [styles.groupRow, pressed && styles.groupRowPressed]}>
          <Avatar name={partnerName(match)} />
          <View className="min-w-0 flex-1 gap-0.5">
            <View className="flex-row items-baseline justify-between gap-2">
              <Typography weight="semibold" numberOfLines={1} className="min-w-0 flex-1">{partnerName(match)}</Typography>
              {last && <Typography type="body-xs" color="muted">{listTime(last.createdAt)}</Typography>}
            </View>
            <Typography type="body-sm" color="muted" numberOfLines={2}>
              {last ? `${last.authorId === me.userId ? 'You: ' : ''}${last.text}` : 'Say hello'}
            </Typography>
          </View>
          <ChevronRight size={17} color="#625d72" aria-hidden />
        </Pressable>
      </View>;
    })}
  </ScrollView>;
}

function Chat({ conversation, me }: { conversation: Conversation; me: Me }) {
  const { messages, error, loaded, canSend, retry, send, action } = useMatchMessages(conversation.match.id, conversation.canMessage);
  const [draft, setDraft] = useState('');
  const [offset, setOffset] = useState(0);
  const box = useRef<ComponentRef<typeof View>>(null);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const name = partnerName(conversation.match);
  const submit = async () => {
    const text = draft.trim();
    if (text && await send(text)) setDraft(current => current.trim() === text ? '' : current);
  };
  // The sheet sits below the top of the window; KeyboardAvoidingView needs that offset.
  return <View ref={box} className="flex-1" onLayout={() => box.current?.measureInWindow((_x, y) => setOffset(y))}>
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
            <View style={[styles.bubble, own ? styles.ownBubble : styles.theirBubble]}
              accessibilityLabel={`${own ? 'You' : name}: ${message.text}`}>
              <Typography style={own ? { color: '#fff' } : undefined}>{message.text}</Typography>
            </View>
          </View>;
        })}
      </ScrollView>
      {action.error ? <View className="px-4 pb-2"><Feedback error={action.error} /></View> : null}
      {canSend ? <View style={styles.composer}>
        <View className="min-w-0 flex-1">
          <HeroInput value={draft} onChangeText={setDraft} placeholder={`Message ${name}`} maxLength={1000} multiline
            accessibilityLabel="Message" variant="primary" className="max-h-32 focus:border-accent" />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Send" disabled={action.busy || !draft.trim()} onPress={submit}
          style={({ pressed }) => [styles.send, (pressed || action.busy || !draft.trim()) && { opacity: 0.5 }]}>
          <SendHorizontal size={19} color="#fff" aria-hidden />
        </Pressable>
      </View> : <Typography type="body-sm" color="muted" className="px-5 py-3 text-center">
        Messaging is closed for this introduction.
      </Typography>}
    </KeyboardAvoidingView>
  </View>;
}

function Notifications({ notices, loading }: { notices: Notice[]; loading: boolean }) {
  if (!notices.length) return loading ? <Loading /> : <View className="px-5"><Empty icon={Bell} title="No notifications yet"
    description="Introductions, messages and new videos from your Inspo Groups show up here." /></View>;
  return <ScrollView contentContainerClassName="pb-6">
    {notices.map(notice => <Pressable key={notice.id} accessibilityRole="button" onPress={notice.open}
      className="flex-row gap-4 px-5 py-3.5 active:opacity-70">
      <CreatorAvatar group={{ handle: notice.name, avatar: notice.avatar }} />
      <View className="min-w-0 flex-1 gap-1">
        <Typography weight="bold" numberOfLines={2}>{notice.title}</Typography>
        <Typography numberOfLines={3}>{notice.body}</Typography>
        <Typography type="body-sm" color="muted">{postedAt(notice.at)}</Typography>
      </View>
    </Pressable>)}
  </ScrollView>;
}

export function InspoPage({ me, active }: { me: Me; active: boolean }) {
  const inspo = useInspo(active);
  const { read, action } = inspo;
  const [adding, setAdding] = useState(false);
  const canFollow = me.membership?.status === 'admitted';

  return <>
    <View className="gap-1">
      <View className="flex-row items-center justify-between gap-3">
        <PageHeading title="Inspo" />
        <View className="flex-row items-center gap-1">
          <RefreshButton onPress={read.refresh} />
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
      <View role="list" className="overflow-hidden rounded-2xl border border-border bg-surface">
        {read.data.followed.map((group, index) => <GroupRow key={group.handle} group={group}
          home={read.data?.homeGroup === group.handle} separated={index > 0} onOpen={() => inspo.open(group.handle)} />)}
      </View>)}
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
  return <>
    {separated && <View style={styles.rowDivider} />}
    <Pressable accessibilityRole="button" accessibilityLabel={`@${group.handle}. ${knownFor}`}
      accessibilityHint="Opens Inspo Group" testID={`inspo-row-${group.handle}`} onPress={onOpen}
      style={({ pressed }) => [styles.groupRow, pressed && styles.groupRowPressed]}>
      <CreatorAvatar group={group} />
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-baseline justify-between gap-2">
          <Typography weight="semibold" numberOfLines={1} className="min-w-0 flex-1">@{group.handle}</Typography>
          {latest && Number.isFinite(Date.parse(latest.publishedAt)) && <Typography type="body-xs" color="muted">
            {shortDate.format(Date.parse(latest.publishedAt))}
          </Typography>}
        </View>
        <Typography type="body-sm" color={filling ? 'default' : 'muted'} className={filling ? 'text-accent' : undefined}
          numberOfLines={2}>{knownFor}</Typography>
      </View>
      <ChevronRight size={17} color="#625d72" aria-hidden />
    </Pressable>
  </>;
}

function ActivityCard({ activity, inspo, onOpenGroup }: { activity: Activity; inspo: Inspo; onOpenGroup?: () => void }) {
  const { group, post } = activity;
  const key = `${group.handle}:${post.id}`;
  return <View className="overflow-hidden rounded-2xl border border-border bg-surface">
    <View className="gap-3 px-4 pb-4 pt-4">
      <Pressable disabled={!onOpenGroup} onPress={onOpenGroup} accessibilityRole={onOpenGroup ? 'button' : undefined}
        accessibilityHint={onOpenGroup ? 'Opens Inspo Group' : undefined} className="flex-row items-center gap-3 active:opacity-70">
        <CreatorAvatar group={group} />
        <View className="min-w-0 flex-1 gap-0.5">
          <Typography weight="semibold" numberOfLines={1}>@{group.handle}</Typography>
          <Typography type="body-sm" color="muted" numberOfLines={1}>{postedAt(post.publishedAt)} · Instagram</Typography>
          {group.knownFor && <View className="flex-row items-center gap-1.5">
            <Clapperboard size={14} color="#625d72" aria-hidden />
            <Typography type="body-sm" color="muted" numberOfLines={1} className="min-w-0 flex-1">{group.knownFor}</Typography>
          </View>}
        </View>
      </Pressable>
      <Typography type="h4" weight="bold" numberOfLines={3}>{activityTitle(activity)}</Typography>
      <StanleyDescription preview={post.preview} />
    </View>
    <InstagramVideo post={post} poster={group.avatar} playing={inspo.playing === key}
      onPlay={() => inspo.setPlaying(key)} onStop={() => inspo.setPlaying(undefined)} />
  </View>;
}

function StanleyDescription({ preview }: { preview: CreatorPost['preview'] }) {
  const [expanded, setExpanded] = useState(false);
  if (preview?.status === 'pending') return <Typography type="body-sm" color="muted">Stanley is writing a description…</Typography>;
  if (preview?.status !== 'ready') return null;
  // ponytail: length heuristic for "Read more"; measure rendered lines if short texts get clipped.
  const long = preview.text.length > 120;
  return <View className="items-start gap-1">
    <Typography color="muted" numberOfLines={long && !expanded ? 2 : undefined}>
      <Typography weight="semibold" color="muted">Stanley · </Typography>{preview.text}
    </Typography>
    {long && <Pressable accessibilityRole="button" hitSlop={12} onPress={() => setExpanded(value => !value)}>
      <Typography type="body-sm" weight="semibold" className="text-accent">{expanded ? 'Show less' : 'Read more'}</Typography>
    </Pressable>}
  </View>;
}

function SelectedGroup({ inspo, canFollow }: { inspo: Inspo; canFollow: boolean }) {
  const { navigate } = useRuntime();
  const reduceMotion = useReducedMotion();
  const { read, action, follow, selected, setSelected } = inspo;
  const group = read.data?.followed.find(item => item.handle === selected);
  if (!group) return null;
  const home = read.data?.homeGroup === group.handle;
  const videos = groupVideos(group);
  const close = () => { setSelected(undefined); inspo.setPlaying(undefined); };

  return <Modal visible animationType={reduceMotion ? 'fade' : 'slide'} presentationStyle="pageSheet"
    allowSwipeDismissal onRequestClose={close}>
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']} accessibilityViewIsModal>
      <View className="flex-row items-center gap-3 border-b border-border px-5 py-3">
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
      <ScrollView contentContainerClassName="gap-3 px-5 pb-6 pt-4">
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
      </ScrollView>
    </SafeAreaView>
  </Modal>;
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
