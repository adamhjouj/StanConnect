import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { groupXp, type GroupLeaderboard } from '../../web/lib/contracts/feed';
import { ArrowDown, ArrowUp, ChevronRight, Coffee, Crown, PenLine, Trophy, type LucideIcon } from '../ui/icons';
import { Avatar } from '../ui/Kit';
import { easeOut, riseIn, settleIn } from '../ui/nativeMotion';
import { lift, palette, stan, type } from '../ui/theme';
import { Burst, CountUp, GrowBar, StanleyMood, useFirstSight } from './Alive';

type Entry = GroupLeaderboard['entries'][number];
/** Places each member moved since this phone last showed the board: up is positive, `new` wasn't on it then. */
type Moves = Record<string, number | 'new'>;
type Seen = { resetsAt: string; ranks: Record<string, number> };

// The podium's medals, from Stan's palette: gold, silver and the orange of a bronze.
const medals = [
  { ring: palette.gold, top: palette.goldSoft, bottom: palette.goldLight, height: 96 },
  { ring: palette.silver, top: palette.silverLight, bottom: '#f8f9fb', height: 72 },
  { ring: palette.flame, top: palette.flameSoft, bottom: palette.flameLight, height: 56 },
] as const;

const day = 24 * 60 * 60 * 1000;
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
export function ordinal(place: number) {
  const tens = place % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][place % 10] ?? 'th';
  return `${place}${suffix}`;
}
export function resetsIn(resetsAt: string) {
  const days = Math.ceil((Date.parse(resetsAt) - Date.now()) / day);
  return days <= 0 ? 'Resets today' : days === 1 ? 'Resets tomorrow' : `Resets in ${days} days`;
}

/** What it takes to pass someone `gap` XP ahead: posts if today's allowance covers it, meetups if not. */
function toPass(gap: number) {
  const posts = Math.floor(gap / groupXp.post) + 1;
  if (posts <= groupXp.dailyPosts) return `${posts === 1 ? 'One post' : `${posts} posts`} today ${posts === 1 ? 'puts' : 'put'} you ahead.`;
  const meetups = Math.floor(gap / groupXp.meetup) + 1;
  return `${meetups === 1 ? 'One meetup' : `${meetups} meetups`} ${meetups === 1 ? 'puts' : 'put'} you ahead.`;
}

/** Your place on the board, or the place after last when you're not on it. */
export function rankOf(board: GroupLeaderboard) {
  const index = board.entries.findIndex(entry => entry.userId === board.me);
  return index < 0 ? board.entries.length + 1 : index + 1;
}

/**
 * Floats at the top of the group's sheet for a few seconds when a post or a check-in has just carried you up the board,
 * with the one burst it earns. It floats, rather than sitting in the list, so nothing moves under the keyboard.
 */
export function ClimbToast({ from, to, onDone }: { from: number; to: number; onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, 3500);
    return () => clearTimeout(timer);
  }, [onDone]);
  return <Animated.View entering={settleIn} exiting={FadeOut.duration(200)} style={styles.toast} accessibilityLiveRegion="polite"
    accessible accessibilityLabel={`You’re ${ordinal(to)} now, up from ${ordinal(from)}.`}>
    <View style={styles.toastIcon}><Trophy size={18} color={palette.mintDark} strokeWidth={2.25} aria-hidden /></View>
    <Text style={styles.toastText}><Text style={styles.toastStrong}>You’re {ordinal(to)} now.</Text> Up from {ordinal(from)}.</Text>
    <Burst trigger={from - to} />
  </Animated.View>;
}

/**
 * Your place in one group's week, for the Feed: the top three's faces, where you stand and the gap to the next place.
 * Opens the group on its leaderboard.
 */
export function StandingCard({ handle, board, onOpen }: { handle: string; board: GroupLeaderboard; onOpen: () => void }) {
  const rank = rankOf(board);
  const entry = board.entries[rank - 1];
  const above = board.entries[rank - 2];
  const below = board.entries[rank];
  const headline = !board.entries.length ? 'The board is empty this week'
    : !entry ? 'You’re not on the board yet' : rank === 1 ? 'You’re first this week' : `You’re ${ordinal(rank)} this week`;
  const gap = !entry ? `A post earns ${groupXp.post} XP` : above ? `${above.xp - entry.xp} XP behind ${firstName(above.name)}`
    : below ? `${entry.xp - below.xp} XP ahead of ${firstName(below.name)}` : 'Nobody else has XP yet';
  const detail = `${gap} in @${handle}`;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${headline}. ${detail}.`} accessibilityHint="Opens the leaderboard"
    onPress={onOpen} style={({ pressed }) => [styles.standing, pressed && styles.standingPressed]}>
    <View style={styles.standingFaces}>
      {board.entries.length ? board.entries.slice(0, 3).map((person, place) => <View key={person.userId}
        style={[styles.standingFace, { borderColor: medals[place]!.ring, zIndex: 3 - place }, place > 0 && styles.standingStacked]}>
        <Avatar name={person.name} size={30} />
      </View>) : <View style={styles.standingTrophy}><Trophy size={20} color={palette.flame} strokeWidth={2.25} aria-hidden /></View>}
    </View>
    <View style={styles.standingText}>
      <Text style={styles.standingTitle} numberOfLines={1}>{headline}</Text>
      <Text style={styles.standingDetail} numberOfLines={2}>{detail}</Text>
    </View>
    <ChevronRight size={18} color={stan.faint} aria-hidden />
  </Pressable>;
}

function parseSeen(raw: string | null): Seen | null {
  try {
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (!value || typeof value !== 'object' || !('resetsAt' in value) || !('ranks' in value)) return null;
    const { resetsAt, ranks } = value;
    return typeof resetsAt === 'string' && ranks && typeof ranks === 'object' ? { resetsAt, ranks: ranks as Record<string, number> } : null;
  }
  catch { return null; }
}

/**
 * Who moved since this phone last showed the board, then remembers the board as shown now.
 * Worked out once when the board opens, so the arrows stay put while it's open; a new week starts without any.
 */
function useMoves(handle: string, board: GroupLeaderboard) {
  const [moves, setMoves] = useState<Moves>();
  const key = `stanconnect:leaderboard-seen:${handle}`;
  useEffect(() => {
    if (moves) return;
    let live = true;
    void AsyncStorage.getItem(key).then(parseSeen, () => null).then(seen => {
      if (!live) return;
      const next: Moves = {};
      if (seen && Date.parse(seen.resetsAt) === Date.parse(board.resetsAt)) board.entries.forEach((entry, index) => {
        const before = seen.ranks[entry.userId];
        next[entry.userId] = typeof before === 'number' ? before - (index + 1) : 'new';
      });
      setMoves(next);
    });
    return () => { live = false; };
  }, [board, key, moves]);
  useEffect(() => {
    if (!moves) return;
    const ranks = Object.fromEntries(board.entries.map((entry, index) => [entry.userId, index + 1]));
    void AsyncStorage.setItem(key, JSON.stringify({ resetsAt: board.resetsAt, ranks } satisfies Seen)).catch(() => {});
  }, [board, key, moves]);
  return moves;
}

/**
 * This week's standings in an Inspo Group: where you are and what it takes to climb, the top three on a podium,
 * everyone else with a bar against the leader, and how XP is earned. Tap anyone for how they earned theirs.
 */
export function Standings({ handle, board, climbedHere = 0 }: {
  handle: string; board: GroupLeaderboard;
  /** Places you've climbed while the board has been open, from a post or a check-in. */
  climbedHere?: number;
}) {
  const moves = useMoves(handle, board);
  const [open, setOpen] = useState<string>();
  const toggle = (userId: string) => setOpen(current => current === userId ? undefined : userId);
  const { entries } = board;
  const leader = entries[0]?.xp || 1;
  const opened = entries.findIndex(entry => entry.userId === open);
  const sinceLook = moves?.[board.me];

  if (!entries.length) return <View style={styles.standings}>
    <View style={styles.empty}>
      <StanleyMood mood="sleeping" size={88} />
      <Text style={styles.emptyTitle}>No XP yet this week</Text>
      <Text style={styles.emptyBody}>Post or meet up to take first place. {resetsIn(board.resetsAt)}.</Text>
    </View>
    <Earn />
  </View>;

  return <View style={styles.standings}>
    <YouCard board={board} sinceLook={typeof sinceLook === 'number' ? Math.max(0, sinceLook) : 0} climbedHere={climbedHere} />
    <View>
      <View style={styles.podium}>
        {[1, 0, 2].filter(place => place < entries.length).map(place => {
          const entry = entries[place]!;
          return <Step key={entry.userId} handle={handle} entry={entry} place={place} you={entry.userId === board.me}
            move={moves?.[entry.userId]} open={open === entry.userId} onPress={() => toggle(entry.userId)} />;
        })}
      </View>
      {opened >= 0 && opened < 3 && <Detail key={open} entries={entries} index={opened} you={open === board.me} />}
    </View>
    {entries.length > 3 && <View role="list" accessibilityLabel="Everyone else this week" style={styles.rows}>
      {entries.slice(3).map((entry, offset) => {
        const index = offset + 3;
        const you = entry.userId === board.me;
        return <View key={entry.userId}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === entry.userId }}
            accessibilityLabel={`${ordinal(index + 1)}, ${entry.name}${you ? ', you' : ''}, ${entry.xp} XP${moveLabel(moves?.[entry.userId])}`}
            accessibilityHint="Shows how they earned it" onPress={() => toggle(entry.userId)}
            style={({ pressed }) => [styles.row, you && styles.rowYou, pressed && styles.rowPressed]}>
            <Text style={styles.rowPlace}>{index + 1}</Text>
            <Avatar name={entry.name} size={40} />
            <View style={styles.rowMain}>
              <View style={styles.rowTop}>
                <Text numberOfLines={1} style={styles.rowName}>{entry.name}{you ? ' (you)' : ''}</Text>
                <Move move={moves?.[entry.userId]} />
              </View>
              <GrowBar id={`board:${handle}:${entry.userId}`} fraction={entry.xp / leader} height={6} delay={offset * 60}
                color={you ? stan.accent : palette.iris300} track={you ? '#ffffff' : palette.silverLight} />
            </View>
            <Text style={styles.rowXp}>{entry.xp}<Text style={styles.unit}> XP</Text></Text>
          </Pressable>
          {open === entry.userId && <Detail entries={entries} index={index} you={you} />}
        </View>;
      })}
    </View>}
    <Earn />
  </View>;
}

/** Where you stand, pinned above the podium on Stan's own gradient, with what it takes to climb. */
function YouCard({ board, sinceLook, climbedHere }: { board: GroupLeaderboard; sinceLook: number; climbedHere: number }) {
  const climbed = sinceLook + climbedHere;
  const index = board.entries.findIndex(entry => entry.userId === board.me);
  const entry = board.entries[index];
  const above = index > 0 ? board.entries[index - 1] : undefined;
  const below = board.entries[index + 1];
  const headline = !entry ? 'You’re not on the board yet' : index === 0 ? 'You’re in first' : `You’re ${ordinal(index + 1)}`;
  const detail = !entry ? `Your first post earns ${groupXp.post} XP.`
    : above ? `${above.xp - entry.xp} XP behind ${firstName(above.name)}. ${toPass(above.xp - entry.xp)}`
    : below ? `${entry.xp - below.xp} XP ahead of ${firstName(below.name)}. Keep posting to hold it.`
    : 'Nobody else has XP yet this week.';
  return <View>
    <LinearGradient colors={[palette.iconFrom, palette.iconTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.you}
      accessible accessibilityLabel={`${headline}. ${detail} ${resetsIn(board.resetsAt)}.${climbed ? ` Up ${plural(climbed, 'place')}.` : ''}`}>
      <View style={styles.youTop}>
        <View style={styles.youRank}>
          {entry ? <Text style={styles.youRankText}><Text style={styles.youHash}>#</Text>{index + 1}</Text>
            : <PenLine size={22} color="#ffffff" aria-hidden />}
        </View>
        <View style={styles.youText}>
          <Text style={styles.youHeadline}>{headline}</Text>
          <Text style={styles.youDetail}>{detail}</Text>
        </View>
      </View>
      {entry && above && <GrowBar id={`you:${board.resetsAt}:${board.me}`} fraction={entry.xp / above.xp} height={6}
        color="#ffffff" track="rgba(255, 255, 255, 0.25)" />}
      <View style={styles.youFoot}>
        <Text style={styles.youMeta}>{entry ? `${entry.xp} XP this week · ` : ''}{resetsIn(board.resetsAt)}</Text>
        {climbed > 0 && <View style={styles.climbed}>
          <ArrowUp size={13} color={palette.mintDark} strokeWidth={3} aria-hidden />
          <Text style={styles.climbedText}>{plural(climbed, 'place')}</Text>
        </View>}
      </View>
    </LinearGradient>
    {/* Climbing since the last look is rare enough to celebrate. A climb while the board is open is cheered at the composer. */}
    <Burst trigger={sinceLook} />
  </View>;
}

/** One place on the podium: a face ringed in its medal, the XP, and a block that rises the first time it's seen. */
function Step({ handle, entry, place, you, move, open, onPress }: {
  handle: string; entry: Entry; place: number; you: boolean; move?: number | 'new'; open: boolean; onPress: () => void;
}) {
  const medal = medals[place]!;
  const first = useFirstSight(`podium:${handle}:${place}`);
  const height = useSharedValue(first ? 0 : medal.height);
  useEffect(() => {
    height.value = withDelay(first ? [120, 0, 220][place]! : 0,
      withTiming(medal.height, { duration: 700, easing: easeOut, reduceMotion: ReduceMotion.System }));
  }, [first, height, medal.height, place]);
  const block = useAnimatedStyle(() => ({ height: height.value }));
  const size = place === 0 ? 64 : 52;
  return <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
    accessibilityLabel={`${ordinal(place + 1)}, ${entry.name}${you ? ', you' : ''}, ${entry.xp} XP${moveLabel(move)}`}
    accessibilityHint="Shows how they earned it" onPress={onPress} style={styles.step}>
    {({ pressed }) => <>
      <View style={[styles.stepHead, pressed && styles.stepPressed]}>
        {place === 0 ? <Crown size={22} color={palette.gold} fill={palette.goldSoft} strokeWidth={2.25} aria-hidden />
          : <View style={styles.crownSpace} />}
        <View style={[styles.ring, { borderColor: medal.ring, borderRadius: size / 2 + 4 }, open && styles.ringOpen]}>
          <Avatar name={entry.name} size={size} />
        </View>
        <Text numberOfLines={1} style={[styles.stepName, you && styles.stepYou]}>{you ? 'You' : firstName(entry.name)}</Text>
        <View style={styles.stepXp}>
          <CountUp id={`podium-xp:${handle}:${entry.userId}`} value={entry.xp} style={styles.stepFigure} />
          <Text style={styles.unit}> XP</Text>
        </View>
        <Move move={move} />
      </View>
      <Animated.View style={[styles.block, block]}>
        <LinearGradient colors={[medal.top, medal.bottom]} style={StyleSheet.absoluteFill} />
        <View style={[styles.blockEdge, { backgroundColor: medal.ring }]} />
        <Text style={styles.blockPlace}>{place + 1}</Text>
      </Animated.View>
    </>}
  </Pressable>;
}

/** How someone earned their XP, posts against meetups, and how far they are from the people either side. */
function Detail({ entries, index, you }: { entries: Entry[]; index: number; you: boolean }) {
  const entry = entries[index]!;
  const above = entries[index - 1];
  const below = entries[index + 1];
  const meetupXp = entry.meetups * groupXp.meetup;
  // Posts past the day's allowance earn nothing, so post XP is what meetups don't account for.
  const postXp = Math.max(0, entry.xp - meetupXp);
  const gaps = [above && `${above.xp - entry.xp} XP behind ${firstName(above.name)}`,
    below && `${entry.xp - below.xp} XP ahead of ${firstName(below.name)}`].filter(Boolean).join(' · ');
  return <Animated.View entering={riseIn} style={styles.detail}>
    <Text style={styles.detailName} numberOfLines={1}>{you ? 'Your week' : `${firstName(entry.name)}’s week`}</Text>
    <View style={styles.split} aria-hidden>
      {postXp > 0 && <View style={[styles.splitPart, { flex: postXp, backgroundColor: palette.iris500 }]} />}
      {meetupXp > 0 && <View style={[styles.splitPart, { flex: meetupXp, backgroundColor: palette.mint }]} />}
      {!entry.xp && <View style={[styles.splitPart, { flex: 1, backgroundColor: palette.silverLight }]} />}
    </View>
    <View style={styles.detailStats}>
      <Stat icon={PenLine} mark={palette.iris500} label={plural(entry.posts, 'post')} xp={postXp} />
      <Stat icon={Coffee} mark={palette.mintDark} label={plural(entry.meetups, 'meetup')} xp={meetupXp} />
    </View>
    {!!gaps && <Text style={styles.detailGaps}>{gaps}</Text>}
  </Animated.View>;
}

function Stat({ icon: Icon, mark, label, xp }: { icon: LucideIcon; mark: string; label: string; xp: number }) {
  return <View style={styles.stat}>
    <Icon size={15} color={mark} strokeWidth={2.25} aria-hidden />
    <Text style={styles.statLabel}>{label}</Text>
    <Text style={styles.statXp}>{xp} XP</Text>
  </View>;
}

/** How XP is earned, as two tiles rather than a paragraph. */
function Earn() {
  return <View style={styles.earn}>
    <View style={[styles.earnTile, { backgroundColor: palette.primaryLight }]}>
      <PenLine size={16} color={stan.accent} strokeWidth={2.25} aria-hidden />
      <Text style={styles.earnXp}>+{groupXp.post} XP</Text>
      <Text style={styles.earnHow}>a post, for your first {groupXp.dailyPosts} each day</Text>
    </View>
    <View style={[styles.earnTile, { backgroundColor: palette.mintLight }]}>
      <Coffee size={16} color={palette.mintDark} strokeWidth={2.25} aria-hidden />
      <Text style={styles.earnXp}>+{groupXp.meetup} XP</Text>
      <Text style={styles.earnHow}>each, when you meet a member in person</Text>
    </View>
  </View>;
}

function moveLabel(move?: number | 'new') {
  if (move === 'new') return ', new on the board';
  if (!move) return '';
  return move > 0 ? `, up ${plural(move, 'place')}` : `, down ${plural(-move, 'place')}`;
}

/** Up in mint, down in coral, new in sky; nothing when nobody moved. */
function Move({ move }: { move?: number | 'new' }) {
  if (move === undefined || move === 0) return null;
  if (move === 'new') return <View style={[styles.move, { backgroundColor: palette.skyLight }]} aria-hidden>
    <Text style={[styles.moveText, { color: palette.primaryDark }]}>New</Text>
  </View>;
  const up = move > 0;
  const Arrow = up ? ArrowUp : ArrowDown;
  return <View style={[styles.move, { backgroundColor: up ? palette.mintLight : palette.coralLight }]} aria-hidden>
    <Arrow size={11} color={up ? palette.mintDark : palette.coral} strokeWidth={3} />
    <Text style={[styles.moveText, { color: up ? palette.mintDark : palette.coral }]}>{Math.abs(move)}</Text>
  </View>;
}

const styles = StyleSheet.create({
  standings: { gap: 16 },
  you: { padding: 16, gap: 14, borderRadius: 22, borderCurve: 'continuous' },
  youTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  youRank: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.18)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.35)' },
  youRankText: { ...type.figure, fontSize: 24, lineHeight: 29, color: '#ffffff' },
  youHash: { fontSize: 15, color: 'rgba(255, 255, 255, 0.75)' },
  youText: { flex: 1, gap: 3 },
  youHeadline: { ...type.figure, fontSize: 19, lineHeight: 24, color: '#ffffff' },
  youDetail: { fontSize: 15, lineHeight: 20, color: 'rgba(255, 255, 255, 0.88)' },
  youFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 22 },
  youMeta: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: 'rgba(255, 255, 255, 0.8)', fontVariant: ['tabular-nums'] },
  climbed: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, height: 22, borderRadius: 11,
    backgroundColor: palette.mintLight },
  climbedText: { fontSize: 12, fontWeight: '700', color: palette.mintDark },
  podium: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  step: { flex: 1 },
  stepHead: { alignItems: 'center', gap: 4, paddingBottom: 8 },
  stepPressed: { opacity: 0.6 },
  crownSpace: { height: 22 },
  ring: { padding: 2, borderWidth: 2.5 },
  ringOpen: { borderWidth: 4, padding: 0.5 },
  stepName: { marginTop: 4, maxWidth: '100%', fontSize: 15, lineHeight: 20, fontWeight: '600', color: stan.ink },
  stepYou: { color: stan.accent },
  stepXp: { flexDirection: 'row', alignItems: 'baseline' },
  stepFigure: { ...type.figure, fontSize: 18, lineHeight: 22, color: palette.navy, fontVariant: ['tabular-nums'] },
  unit: { fontFamily: undefined, fontSize: 12, fontWeight: '600', color: stan.muted },
  block: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderTopLeftRadius: 14, borderTopRightRadius: 14,
    borderCurve: 'continuous' },
  blockEdge: { position: 'absolute', top: 0, left: 0, right: 0, height: 4 },
  blockPlace: { ...type.figure, fontSize: 28, lineHeight: 34, color: palette.navy, opacity: 0.55 },
  rows: { gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 12, borderRadius: 16,
    borderCurve: 'continuous' },
  rowYou: { backgroundColor: palette.iris100 },
  rowPressed: { backgroundColor: palette.silverLight },
  rowPlace: { width: 20, textAlign: 'center', fontSize: 16, fontWeight: '700', color: stan.faint, fontVariant: ['tabular-nums'] },
  rowMain: { flex: 1, minWidth: 0, gap: 7 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowName: { flexShrink: 1, fontSize: 16, lineHeight: 21, fontWeight: '600', color: stan.ink },
  rowXp: { ...type.figure, fontSize: 17, color: palette.navy, fontVariant: ['tabular-nums'] },
  detail: { marginTop: 8, padding: 14, gap: 10, borderRadius: 18, borderCurve: 'continuous', backgroundColor: palette.paper,
    borderWidth: StyleSheet.hairlineWidth, borderColor: stan.line },
  detailName: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: stan.ink },
  split: { flexDirection: 'row', height: 10, gap: 3, borderRadius: 5, overflow: 'hidden' },
  splitPart: { height: 10 },
  detailStats: { flexDirection: 'row', gap: 16 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statLabel: { fontSize: 14, lineHeight: 19, color: stan.muted },
  statXp: { fontSize: 14, lineHeight: 19, fontWeight: '700', color: stan.ink, fontVariant: ['tabular-nums'] },
  detailGaps: { fontSize: 14, lineHeight: 19, color: stan.muted },
  earn: { flexDirection: 'row', gap: 8 },
  earnTile: { flex: 1, gap: 4, padding: 12, borderRadius: 16, borderCurve: 'continuous' },
  earnXp: { ...type.figure, fontSize: 17, lineHeight: 22, color: palette.navy },
  earnHow: { fontSize: 13, lineHeight: 17, color: stan.muted },
  move: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 18, paddingHorizontal: 5, borderRadius: 9 },
  moveText: { fontSize: 11, lineHeight: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  standing: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingLeft: 12, paddingRight: 12, paddingVertical: 12,
    borderRadius: 20, borderCurve: 'continuous', backgroundColor: palette.goldLight },
  standingPressed: { backgroundColor: palette.goldSoft },
  standingFaces: { flexDirection: 'row', minWidth: 40 },
  standingFace: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#ffffff' },
  standingStacked: { marginLeft: -12 },
  standingTrophy: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff' },
  standingText: { flex: 1, minWidth: 0, gap: 2 },
  standingTitle: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: stan.ink },
  standingDetail: { fontSize: 14, lineHeight: 19, color: stan.muted, fontVariant: ['tabular-nums'] },
  toast: { position: 'absolute', top: 56, left: 16, right: 16, zIndex: 20, flexDirection: 'row', alignItems: 'center', gap: 10,
    padding: 12, borderRadius: 18, borderCurve: 'continuous', backgroundColor: palette.mintLight,
    borderWidth: StyleSheet.hairlineWidth, borderColor: palette.mintSoft, boxShadow: lift },
  toastIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff' },
  toastText: { flex: 1, fontSize: 15, lineHeight: 20, color: palette.mintDark },
  toastStrong: { fontWeight: '700' },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 8 },
  emptyTitle: { ...type.figure, fontSize: 18, lineHeight: 23, color: stan.ink },
  emptyBody: { fontSize: 15, lineHeight: 21, color: stan.muted, textAlign: 'center' },
});
