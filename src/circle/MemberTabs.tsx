import { Button as HeroButton } from 'heroui-native/button';
import { Typography } from 'heroui-native/text';
import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { CreatorGroup, CreatorFeed, Inbox } from '../../web/lib/contracts/feed';
import type { Me } from '../../web/lib/contracts/member';
import { Block, Copy, Disclosure } from '../ui/Content';
import { InstagramVideo } from './InstagramVideo';
import { Field, Form, Input } from '../ui/Form';
import { Avatar, Button, Empty, Feedback, Link, LinkButton, Loading, PageHeading, Panel, ReadError, SourceLink } from '../ui/Kit';
import { ArrowRight, ChevronRight, Coffee, Inbox as InboxIcon, Play, Plus, RefreshCw, UsersRound, X } from '../ui/icons';
import { buttonFeedback } from '../ui/nativeMotion';
import { dateOnly, stringValue, titleCase, TORONTO, useAction, useRead, useRuntime } from './runtime';

const shortDate = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', timeZone: TORONTO });
const styles = StyleSheet.create({
  creatorRow: { minHeight: 80, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  creatorRowPressed: { backgroundColor: '#efebfa' },
  matchIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#efebfa' },
  rowDivider: { height: StyleSheet.hairlineWidth, marginLeft: 72, backgroundColor: '#e5e0ec' },
});

function latestReel(group: CreatorGroup) {
  return group.latestReel === undefined
    ? group.posts.find(post => post.url.startsWith('https://www.instagram.com/reel/')) ?? null
    : group.latestReel;
}

function unavailableReel(group: CreatorGroup) {
  if (group.mediaStatus === 'unconfigured') return 'Instagram posts aren’t connected yet.';
  return group.mediaStatus === 'unavailable' ? 'Recent Reels could not be loaded.' : 'No recent public Reels.';
}

export function FeedPage({ me, active }: { me: Me; active: boolean }) {
  const read = useRead<CreatorFeed>(active ? '/feed' : null);
  const action = useAction();
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<string>();
  const selectedGroup = read.data?.followed.find(group => group.handle === selected);
  const canFollow = me.membership?.status === 'admitted';
  const refreshing = read.data?.followed.some(group => latestReel(group)?.preview?.status === 'pending')
    || selectedGroup?.posts.some(post => post.preview?.status === 'pending');

  useEffect(() => {
    if (!active || !refreshing) return;
    const timer = setInterval(read.refresh, 6000);
    return () => clearInterval(timer);
  }, [active, read.refresh, refreshing]);

  async function follow(handle: string, following: boolean) {
    return action.mutate<CreatorFeed>('/feed/follow', 'PUT', { handle, following });
  }

  function closeGroup() { setSelected(undefined); }

  return <>
    <View className="gap-1">
      <View className="flex-row items-center justify-between gap-3">
        <PageHeading title="Feed" />
        <View className="flex-row items-center gap-1">
          <HeroButton variant="ghost" isIconOnly className="size-11" animation={buttonFeedback}
            accessibilityLabel="Refresh feed" onPress={read.refresh}>
            <RefreshCw size={18} color="#625d72" aria-hidden />
          </HeroButton>
          {canFollow && <HeroButton variant="secondary" isIconOnly className="size-11" animation={buttonFeedback}
            accessibilityLabel={adding ? 'Close add creator' : 'Add creator'}
            accessibilityState={{ expanded: adding }} onPress={() => setAdding(value => !value)}>
            {adding ? <X size={21} color="#5141ca" aria-hidden /> : <Plus size={23} color="#5141ca" aria-hidden />}
          </HeroButton>}
        </View>
      </View>
      <Typography color="muted">The latest from creators you follow.</Typography>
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
    {!selectedGroup && <Feedback {...action} />}
    {canFollow && adding && <Panel title="Add a creator">
      <Form onSubmit={async (values, _, reset) => {
        if (await follow(stringValue(values, 'handle'), true)) {
          reset();
          setAdding(false);
        }
      }}>
        <Field label="Instagram handle"><Input name="handle" placeholder="@creator" required maxLength={100} /></Field>
        <Button type="submit" disabled={action.busy}>Follow creator</Button>
      </Form>
      {!!read.data?.discover.length && <Disclosure title="Other creator groups">
        {read.data.discover.map(handle => <Block key={handle} className="spread">
          <Copy>@{handle}</Copy>
          <Button tone="secondary" disabled={action.busy} onClick={async () => {
            if (await follow(handle, true)) setAdding(false);
          }}>Follow @{handle}</Button>
        </Block>)}
      </Disclosure>}
    </Panel>}
    {read.data && (read.data.followed.length === 0 ? <Empty icon={UsersRound}
      title={canFollow ? 'Follow your first creator' : 'No creator groups followed'}
      description={canFollow ? 'Add an Instagram handle to join its group and see its latest Reel.' : undefined} /> :
      <View className="gap-3">
        <Typography type="h3" accessibilityRole="header">Following</Typography>
        <View role="list" className="overflow-hidden rounded-2xl border border-border bg-surface">
          {read.data.followed.map((group, index) => <CreatorRow key={group.handle} group={group}
            separated={index > 0} onOpen={() => setSelected(group.handle)} />)}
        </View>
      </View>)}
    {selectedGroup && <CreatorGroupSheet group={selectedGroup} home={read.data?.homeGroup === selectedGroup.handle}
      canFollow={canFollow} busy={action.busy} error={action.error} onClose={closeGroup}
      onUnfollow={async () => { if (await follow(selectedGroup.handle, false)) closeGroup(); }} />}
  </>;
}

function CreatorAvatar({ group }: { group: CreatorGroup }) {
  return <View aria-hidden className="relative size-12 shrink-0 items-center justify-center">
    <Avatar name={group.handle} />
    {group.avatar && <Image source={{ uri: group.avatar }} className="absolute inset-0 size-12 rounded-full" />}
  </View>;
}

function CreatorRow({ group, separated, onOpen }: { group: CreatorGroup; separated: boolean; onOpen: () => void }) {
  const reel = latestReel(group);
  const preview = !reel ? unavailableReel(group) : reel.preview?.status === 'ready' ? reel.preview.text :
    reel.caption ?? (reel.preview?.status === 'pending' ? 'Stanley is preparing a preview…' : 'Reel preview unavailable.');
  const published = reel && Date.parse(reel.publishedAt);
  return <>
    {separated && <View style={styles.rowDivider} />}
    <Pressable accessibilityRole="button" accessibilityLabel={`@${group.handle}. ${preview}`}
      accessibilityHint="Opens creator group" testID={`creator-row-${group.handle}`} onPress={onOpen}
      style={({ pressed }) => [styles.creatorRow, pressed && styles.creatorRowPressed]}>
      <CreatorAvatar group={group} />
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-baseline justify-between gap-2">
          <Typography weight="semibold" numberOfLines={1} className="min-w-0 flex-1">@{group.handle}</Typography>
          {published !== null && Number.isFinite(published) && <Typography type="body-xs" color="muted">
            {shortDate.format(published)}
          </Typography>}
        </View>
        <Typography type="body-sm" color="muted" numberOfLines={2}>{preview}</Typography>
      </View>
      <ChevronRight size={17} color="#625d72" aria-hidden />
    </Pressable>
  </>;
}

function CreatorGroupSheet({ group, home, busy, error, canFollow, onClose, onUnfollow }: {
  group: CreatorGroup; home: boolean; busy: boolean; error: string; canFollow: boolean;
  onClose: () => void; onUnfollow: () => Promise<void>;
}) {
  const { navigate } = useRuntime();
  const reduceMotion = useReducedMotion();
  const [playingPost, setPlayingPost] = useState<string>();
  const reel = latestReel(group);
  const otherPosts = group.posts.filter(post => post.id !== reel?.id);
  const posts = reel ? [reel, ...otherPosts] : otherPosts;

  return <Modal visible animationType={reduceMotion ? 'fade' : 'slide'} presentationStyle="pageSheet"
    allowSwipeDismissal onRequestClose={onClose}>
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']} accessibilityViewIsModal>
      <View className="flex-row items-center gap-3 border-b border-border px-5 py-3">
        <CreatorAvatar group={group} />
        <View className="min-w-0 flex-1">
          <Typography type="h3" accessibilityRole="header" numberOfLines={1}>@{group.handle}</Typography>
          {home && <Copy as="small">Your creator group</Copy>}
        </View>
        <HeroButton variant="secondary" isIconOnly className="size-11" animation={buttonFeedback}
          accessibilityLabel="Close creator group" onPress={onClose}>
          <X size={20} color="#5141ca" aria-hidden />
        </HeroButton>
      </View>
      <ScrollView contentContainerClassName="gap-4 px-5 pb-6 pt-4">
        {posts.length === 0 && <Copy className="muted">{unavailableReel(group)}</Copy>}
        {posts.length > 0 && group.mediaStatus === 'unavailable' && <Copy className="muted">Showing the last available posts.</Copy>}
        {posts.map(post => <Block key={post.id} className="list-row">
          <Block className="actions">
            {post.video && <Play size={15} aria-hidden />}
            <Copy as="time">{post.id === reel?.id ? 'Latest Reel' : post.video ? 'Video' : 'Post'} · {dateOnly(post.publishedAt)}</Copy>
          </Block>
          {post.preview?.status === 'ready' ? <Block>
            <Copy as="strong">{post.preview.source === 'caption' ? 'Stanley · From the caption' : 'Stanley · Video summary'}</Copy>
            <Copy>{post.preview.text}</Copy>
          </Block> : <>
            {post.preview && <Copy className="muted">{post.preview.status === 'pending'
              ? 'Stanley is preparing a preview…' : 'Stanley’s preview is unavailable.'}</Copy>}
            {post.caption && <Copy>{post.caption}</Copy>}
          </>}
          {post.video ? <InstagramVideo post={post} playing={playingPost === post.id}
            onPlay={() => setPlayingPost(post.id)} onStop={() => setPlayingPost(undefined)} /> :
            <Block className="actions"><SourceLink url={post.url}>View on Instagram</SourceLink></Block>}
        </Block>)}
        <Block className="actions">
          {home && <Button tone="secondary" onClick={() => { onClose(); navigate('/circle'); }}>View your group</Button>}
          <SourceLink url={`https://www.instagram.com/${group.handle}/`}>Creator profile</SourceLink>
          {canFollow && !home && <Button tone="ghost" disabled={busy} onClick={() => void onUnfollow()}>Unfollow @{group.handle}</Button>}
        </Block>
        <Feedback busy={busy} error={error} />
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
