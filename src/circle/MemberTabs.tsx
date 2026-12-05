import { Button as HeroButton } from 'heroui-native/button';
import { Typography } from 'heroui-native/text';
import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { CreatorFeed, CreatorGroup, CreatorPost, Inbox } from '../../web/lib/contracts/feed';
import type { Me } from '../../web/lib/contracts/member';
import { Block, Copy, Disclosure } from '../ui/Content';
import { InstagramVideo } from './InstagramVideo';
import { StanleyThinking } from './Stanley';
import { Field, Form, Input } from '../ui/Form';
import { Avatar, Button, Empty, Feedback, Link, LinkButton, Loading, PageHeading, Panel, ReadError, SourceLink } from '../ui/Kit';
import { ArrowRight, ChevronRight, Clapperboard, Coffee, Inbox as InboxIcon, Plus, RefreshCw, UsersRound, X } from '../ui/icons';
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
});

type Activity = { group: CreatorGroup; post: CreatorPost };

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

export function HomePage({ me, active }: { me: Me; active: boolean }) {
  const inspo = useInspo(active);
  const { read } = inspo;
  const activities = (read.data?.followed ?? []).flatMap(group => groupVideos(group).map(post => ({ group, post })))
    .sort((first, second) => Date.parse(second.post.publishedAt) - Date.parse(first.post.publishedAt));
  const canFollow = me.membership?.status === 'admitted';
  const filling = read.data?.followed.filter(populating) ?? [];

  return <>
    <View className="gap-1">
      <View className="flex-row items-center justify-between gap-3">
        <PageHeading title="Home" />
        <RefreshButton onPress={read.refresh} />
      </View>
      <Typography color="muted">New videos from your Inspo Groups.</Typography>
    </View>
    {canFollow && <Link to="/rounds" className="panel">
      <View className="flex-row items-center gap-3">
        <View style={styles.matchIcon}><Coffee size={20} color="#5141ca" aria-hidden /></View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Typography weight="semibold">Find a match</Typography>
          <Typography type="body-sm" color="muted">See this week’s matching round.</Typography>
        </View>
      </View>
    </Link>}
    {read.error && <ReadError error={read.error} retry={read.refresh} />}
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
      {canFollow && <LinkButton to="/inspo">Find Inspo Groups</LinkButton>}
    </Empty> : activities.length === 0 && filling.length === 0 ? <Empty icon={Clapperboard} title="No new videos yet"
      description="When creators in your Inspo Groups post a video, it shows up here." /> :
      <View className="gap-3">{activities.map(activity => <ActivityCard key={`${activity.group.handle}:${activity.post.id}`}
        activity={activity} inspo={inspo} onOpenGroup={() => inspo.open(activity.group.handle)} />)}</View>)}
    <SelectedGroup inspo={inspo} canFollow={canFollow} />
  </>;
}

export function InspoPage({ me, active }: { me: Me; active: boolean }) {
  const inspo = useInspo(active);
  const { read, action, follow } = inspo;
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
      <Form onSubmit={async (values, _, reset) => {
        if (await follow(stringValue(values, 'handle'), true)) {
          reset();
          setAdding(false);
        }
      }}>
        <Field label="Creator’s Instagram handle"><Input name="handle" placeholder="@creator" required maxLength={100} /></Field>
        <Button type="submit" disabled={action.busy}>Join Inspo Group</Button>
      </Form>
      {!!read.data?.discover.length && <Disclosure title="Other Inspo Groups">
        {read.data.discover.map(handle => <Block key={handle} className="spread">
          <Copy>@{handle}</Copy>
          <Button tone="secondary" disabled={action.busy} onClick={async () => {
            if (await follow(handle, true)) setAdding(false);
          }}>Join @{handle}</Button>
        </Block>)}
      </Disclosure>}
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

function CreatorAvatar({ group }: { group: CreatorGroup }) {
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
