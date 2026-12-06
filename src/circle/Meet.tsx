import { stan } from '../ui/theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { openAuthSessionAsync } from 'expo-web-browser';
import { PressableFeedback } from 'heroui-native/pressable-feedback';
import { Typography } from 'heroui-native/text';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { montageStyles, tieLabel, tieScore, type Meet, type MeetPitch, type MeetPlace, type MeetPlan } from '../../web/lib/contracts/meet';
import type { CircleDirectory, Me } from '../../web/lib/contracts/member';
import { Field, Form, Input } from '../ui/Form';
import { Avatar, Button, Empty, Feedback, Loading, PageHeading, Panel, ReadError, SourceLink } from '../ui/Kit';
import { ArrowUp, CalendarDays, Handshake, Heart, MapPin, Play, ThumbsDown, ThumbsUp } from '../ui/icons';
import { buttonFeedback, easeOut, settleIn } from '../ui/nativeMotion';
import { ConnectlySays } from './Connectly';
import { videoFrame } from './InstagramVideo';
import { dateTime, errorMessage, requestUuid, stringValue, TORONTO, useAction, useRead, useRuntime } from './runtime';

const InlineVideo = lazy(() => import('./InstagramInlinePlayer'));
const pushes = Platform.OS !== 'web';
const useLastResponse = pushes ? Notifications.useLastNotificationResponse : () => undefined;

if (pushes) Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/** Registers this device for Meet pushes, opens Meet from a tapped push, and returns the tab badge. */
export function useMeetTab(enabled: boolean) {
  const { request, navigate } = useRuntime();
  const read = useRead<Meet>(enabled ? '/meet' : null);
  const { refresh } = read;
  const last = useLastResponse();
  const opened = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(refresh, 30_000);
    const received = pushes ? Notifications.addNotificationReceivedListener(refresh) : null;
    return () => { clearInterval(timer); received?.remove(); };
  }, [enabled, refresh]);

  useEffect(() => {
    const id = last?.notification.request.identifier;
    const path = last?.notification.request.content.data?.path;
    if (!enabled || !id || opened.current === id || (path !== '/meet' && path !== '/feed/stanley')) return;
    opened.current = id;
    navigate(path);
  }, [enabled, last, navigate]);

  useEffect(() => {
    const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
    // ponytail: no EAS project means no Expo push token; the badge still updates by polling.
    if (!enabled || !pushes || !projectId) return;
    void (async () => {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', { name: 'Meet', importance: AndroidImportance.HIGH });
      }
      const { granted } = await Notifications.requestPermissionsAsync();
      if (!granted) return;
      const { data: pushToken } = await Notifications.getExpoPushTokenAsync({ projectId });
      await request('/meet/settings', 'PUT', { pushToken });
    })().catch(() => {});
  }, [enabled, request]);

  return read.data?.badge ?? 0;
}

function PitchVideo({ url }: { url: string }) {
  const [playing, setPlaying] = useState(false);
  if (playing) return <Suspense fallback={<View style={videoFrame.frame}><ActivityIndicator color="#fff" /></View>}>
    <InlineVideo url={url} />
  </Suspense>;
  return <Pressable accessibilityRole="button" accessibilityLabel="Play Montage Pitch" onPress={() => setPlaying(true)}
    style={[videoFrame.frame, { borderRadius: 16, borderCurve: 'continuous' }]}>
    {({ pressed }) => <View style={[videoFrame.play, pressed && { opacity: 0.6 }]}><Play size={30} color="#fff" fill="#fff" aria-hidden /></View>}
  </Pressable>;
}

function Person({ name, handle, note, children }: { name: string; handle: string | null; note?: string | null; children?: ReactNode }) {
  return <View className="flex-row items-center gap-3">
    <Avatar name={name} />
    <View className="min-w-0 flex-1 gap-0.5">
      <Typography weight="semibold" numberOfLines={1}>{name}</Typography>
      {handle && <Typography type="body-sm" color="muted" numberOfLines={1}>@{handle}</Typography>}
      {note && <Typography type="body-sm" color="muted" numberOfLines={2}>{note}</Typography>}
    </View>
    {children}
  </View>;
}

/** The montage Connectly cut of someone, and how they could fit in your videos. */
function Pitch({ name, pitch }: { name: string; pitch: MeetPitch }) {
  return <>
    {pitch.video === 'ready' && pitch.videoUrl ? <PitchVideo url={pitch.videoUrl} />
      : pitch.video === 'pending' && <Typography color="muted">Connectly is cutting {name}’s Montage Pitch…</Typography>}
    {pitch.ideas ? <View className="gap-2">
      <Typography weight="semibold">How {name} could fit in your videos</Typography>
      {pitch.ideas.map((idea, index) => <View key={idea.title} className="flex-row gap-3">
        <Typography weight="semibold" className="text-accent" style={styles.count}>{index + 1}</Typography>
        <Typography className="min-w-0 flex-1"><Typography weight="semibold">{idea.title}. </Typography>{idea.detail}</Typography>
      </View>)}
    </View> : <Typography color="muted">Connectly is writing collab ideas…</Typography>}
  </>;
}

export function MeetPage({ me, active }: { me: Me; active: boolean }) {
  const read = useRead<Meet>(active ? '/meet' : null);
  const circle = useRead<CircleDirectory>(active ? '/circle' : null);
  const action = useAction();
  const { request, refresh, navigate } = useRuntime();
  const data = read.data;
  const working = data?.received.some(item => item.pitch.video === 'pending' || !item.pitch.ideas)
    || data?.matches.some(match => match.plan?.status === 'scheduling' || match.plan?.status === 'choosing');

  useEffect(() => {
    if (!active || !working) return;
    const timer = setInterval(read.refresh, 6000);
    return () => clearInterval(timer);
  }, [active, read.refresh, working]);

  useEffect(() => {
    if (!active || !data?.matches.length) return;
    let focused = true;
    async function revealNewPlace(matches: Meet['matches']) {
      for (const match of matches) {
        if (!match.plan?.place) continue;
        const key = `meet-reveal:${match.userId}:${match.plan.place.name}`;
        const seen = await AsyncStorage.getItem(key);
        if (!focused) return;
        if (seen) continue;
        navigate(`/meet/reveal/${match.userId}`);
        await AsyncStorage.setItem(key, '1');
        return;
      }
    }
    void revealNewPlace(data.matches).catch(() => {});
    return () => { focused = false; };
  }, [active, data?.matches, navigate]);

  const want = (userId: string, value: boolean, message?: string) =>
    action.mutate<Meet>(`/meet/${userId}`, 'PUT', { want: value }, message);
  const connectCalendar = () => action.run(async () => {
    const verifier = `${requestUuid()}${requestUuid()}`;
    const challenge = await digestStringAsync(CryptoDigestAlgorithm.SHA256, verifier);
    const { url } = await request<{ url: string | null }>('/meet/calendar', 'POST', { challenge });
    // Demo mode answers with no URL: it has no Google to open and connects the calendar itself.
    if (url) {
      const result = await openAuthSessionAsync(url, 'stanconnect://meet');
      const ticket = result.type === 'success' ? /[?&]calendar=([0-9a-f-]{36})(?:&|$)/i.exec(result.url)?.[1] : undefined;
      if (!ticket) throw new Error('Google Calendar wasn’t connected. Try again.');
      await request<Meet>('/meet/settings', 'PUT', { calendar: { ticket, verifier } });
    }
    refresh();
  }, 'Google Calendar connected.');

  if (read.error) return <ReadError error={read.error} retry={read.refresh} />;
  if (!data) return <Loading />;
  const suggested = data.suggested ?? [];
  const busy = new Set([...data.matches, ...data.received, ...suggested].map(item => item.userId));
  const ties = new Map(data.ties.map(tie => [tie.userId, tie]));
  // People you're tied to through contacts or shared inspiration come first.
  const people = (circle.data?.members ?? []).filter(member => member.userId !== me.userId && !busy.has(member.userId))
    .sort((a, b) => tieScore(ties.get(b.userId)) - tieScore(ties.get(a.userId)));
  const ready = data.calendar && data.origin;
  const planning = data.matches.find(match => match.plan?.status !== 'planned');

  return <>
    <PageHeading title="Meet" description="Creators who want to meet you, and the ones you’d like to meet." />
    <ConnectlySays active={active} message={suggested[0] ? `${suggested[0].name} just joined @${suggested[0].group}’s Inspo Group. I cut a montage so you can see their work.`
      : data.received.length > 1 ? `${data.received.length} creators want to meet you. Watch their intros below.`
      : data.received[0] ? `${data.received[0].name} wants to meet you. I cut their intro video for you.`
      : planning ? `You and ${planning.name} both want to meet! Let’s find a time and a spot.`
      : people.length ? 'I’m watching your circle for creators you’d click with. Tap Want to Meet and I’ll send them your intro.'
      : 'I’m keeping watch for creators you’d click with. I’ll ping you when I spot one.'} />
    <Feedback {...action} />

    {data.matches.length > 0 && !ready && <Panel title="Plan your meetups"
      description="Connectly finds hours you’re both free and spots between you. Then you both swipe and rank.">
      {!data.calendar && (data.calendarAvailable
        ? <Button disabled={action.busy} onClick={() => void connectCalendar()}>Connect Google Calendar</Button>
        : <Typography color="muted">Calendar connections aren’t set up yet.</Typography>)}
      {data.calendar && <Typography color="muted">Google Calendar connected.</Typography>}
      <Form onSubmit={async values => {
        await action.mutate<Meet>('/meet/settings', 'PUT', { origin: stringValue(values, 'origin') });
      }}>
        <Field label="Where will you be coming from?" hint="A neighbourhood or intersection is enough.">
          <Input name="origin" defaultValue={data.origin ?? ''} placeholder="Queen and Ossington" required maxLength={120} />
        </Field>
        <Button type="submit" tone="secondary" disabled={action.busy}>Save starting point</Button>
      </Form>
    </Panel>}

    {data.matches.map(match => <Panel key={match.userId}>
      <Person name={match.name} handle={match.handle} note={`Private · only you and ${match.name} see this plan`} />
      <MatchPlan match={match} ready={Boolean(ready)} />
    </Panel>)}

    {suggested.map(item => <Panel key={item.userId}>
      <Person name={item.name} handle={item.handle} note={`New in @${item.group}’s Inspo Group, which you’re in too`} />
      <Typography weight="semibold">Connectly thinks you’d click with {item.name}</Typography>
      <Pitch name={item.name} pitch={item.pitch} />
      <View className="gap-2">
        <Button disabled={action.busy} onClick={() => void want(item.userId, true, `Connectly is sending ${item.name} your Montage Pitch.`)}>Want to Meet</Button>
        <Button tone="ghost" disabled={action.busy} onClick={() => void want(item.userId, false)}>Not now</Button>
      </View>
    </Panel>)}

    {data.received.map(item => <Panel key={item.userId}>
      <Person name={item.name} handle={item.handle} />
      <Typography weight="semibold">{item.name} wants to meet you</Typography>
      <Pitch name={item.name} pitch={item.pitch} />
      <View className="gap-2">
        <Button disabled={action.busy} onClick={() => void want(item.userId, true, `You and ${item.name} both want to meet.`)}>Want to Meet</Button>
        <Button tone="ghost" disabled={action.busy} onClick={() => void want(item.userId, false)}>Not now</Button>
      </View>
    </Panel>)}

    {/* Below everything waiting on an answer, so a new pitch is the first thing on the page. */}
    <Panel title="Your Montage Pitch" description="Pick the look Connectly cuts your intro video in. It applies to pitches you send from now on.">
      <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
        {montageStyles.map(style => <Button key={style} tone={style === data.montageStyle ? 'primary' : 'secondary'}
          disabled={action.busy} aria-checked={style === data.montageStyle} role="radio"
          onClick={() => void action.mutate<Meet>('/meet/settings', 'PUT', { montageStyle: style })}>
          {style[0].toUpperCase() + style.slice(1)}
        </Button>)}
      </View>
    </Panel>

    {people.length > 0 ? <Panel title="Creators in your circle">
      {people.map(member => {
        const sent = data.sent.includes(member.userId);
        return <Person key={member.userId} name={member.displayName} handle={null} note={tieLabel(ties.get(member.userId))}>
          <Button tone={sent ? 'secondary' : 'primary'} disabled={action.busy}
            onClick={() => void want(member.userId, !sent, sent ? undefined : `Connectly is sending ${member.displayName} your Montage Pitch.`)}>
            {sent ? 'Requested' : 'Want to Meet'}
          </Button>
        </Person>;
      })}
    </Panel> : data.matches.length + data.received.length + suggested.length === 0 && (circle.error
      ? <ReadError error={circle.error} retry={circle.refresh} />
      : circle.data ? <Empty icon={Handshake} title="No one to meet yet" description="Creators appear here when they join your circle." />
      : <Loading />)}
  </>;
}

function MatchPlan({ match, ready }: { match: Meet['matches'][number]; ready: boolean }) {
  const plan = match.plan;
  if (plan?.status === 'planned' && plan.startAt) return <View className="gap-2">
    <Typography weight="semibold">You’re meeting {match.name}</Typography>
    <View className="flex-row items-center gap-2">
      <CalendarDays size={16} color={stan.muted} aria-hidden />
      <Typography className="min-w-0 flex-1">{dateTime(plan.startAt, TORONTO)} · 1 hour</Typography>
    </View>
    {plan.place ? <>
      {!!plan.place.imageUrl && <Image source={{ uri: plan.place.imageUrl }} accessibilityLabel={`Photo of ${plan.place.name}`} style={styles.photo} />}
      <View className="flex-row items-center gap-2">
        <MapPin size={16} color={stan.muted} aria-hidden />
        <Typography className="min-w-0 flex-1">{[plan.place.name, plan.place.address].filter(Boolean).join(', ')}</Typography>
      </View>
      {plan.place.why ? <Typography type="body-sm" color="muted">{plan.place.why}</Typography> : null}
      <SourceLink url={plan.place.mapsUrl}>Open in Maps</SourceLink>
    </> : <Typography color="muted">Choose a café together.</Typography>}
  </View>;
  if (plan?.status === 'choosing') return <Choosing match={match} plan={plan} />;
  if (plan?.status === 'scheduling') return <Typography color="muted">You both want to meet. Connectly is finding times and spots between you…</Typography>;
  if (plan?.status === 'failed') return <Typography color="muted">Connectly couldn’t find a free hour this week. Update your starting point to try again.</Typography>;
  return <Typography color="muted">{ready
    ? `You both want to meet. Waiting for ${match.name} to connect their calendar.`
    : `You both want to meet. Connect your calendar so Connectly can find a time.`}</Typography>;
}

type Vote = 'heart' | 'like' | 'pass';

/** Swipe spots; the first one you both heart is where you're meeting. Then rank the times. */
function Choosing({ match, plan }: { match: Meet['matches'][number]; plan: MeetPlan }) {
  const { request, refresh } = useRuntime();
  const times = useAction();
  const [gone, setGone] = useState<string[]>([]);
  const [error, setError] = useState('');
  const queue = useRef(Promise.resolve());
  const deck = plan.deck.filter(spot => !gone.includes(spot.name));
  const top = deck[0];

  // One request at a time: the server rewrites this person's whole list of votes.
  const send = (task: () => Promise<unknown>, undo: () => void) => {
    setError('');
    queue.current = queue.current.then(task).then(() => {}, cause => { undo(); setError(errorMessage(cause)); }).finally(refresh);
  };
  const vote = (name: string, choice: Vote) => {
    setGone(list => [...list, name]);
    send(() => request<Meet>(`/meet/${match.userId}/place`, 'PUT', { name, vote: choice }),
      () => setGone(list => list.filter(item => item !== name)));
  };
  const suggest = (name: string) => new Promise<boolean>(resolve => send(async () => {
    await request<Meet>(`/meet/${match.userId}/suggest`, 'POST', { name });
    resolve(true);
  }, () => resolve(false)));

  return <View className="gap-4">
    {plan.place ? <Animated.View entering={settleIn} style={styles.match}>
      <View className="flex-row items-center gap-2">
        <MapPin size={18} color={PURPLE} aria-hidden />
        <Typography weight="semibold" className="min-w-0 flex-1">It’s set. You and {match.name} are meeting at</Typography>
      </View>
      {!!plan.place.imageUrl && <Image source={{ uri: plan.place.imageUrl }} accessibilityLabel={`Photo of ${plan.place.name}`} style={styles.photo} />}
      <Typography.Heading type="h4">{plan.place.name}</Typography.Heading>
      {plan.place.address ? <Typography type="body-sm" color="muted">{plan.place.address}</Typography> : null}
      <SourceLink url={plan.place.mapsUrl}>Open in Maps</SourceLink>
    </Animated.View> : <>
      {top ? <SpotCard key={top.name} spot={top} more={deck.length > 1} onVote={choice => vote(top.name, choice)}
        label={`Double-tap the one you love. If ${match.name} hearts it too, you’re meeting there.`} />
        : <Typography color="muted">{plan.deck.length > deck.length ? 'Checking for a match…'
          : plan.partner.swiped ? `Connectly couldn’t find spots this time. Suggest one to ${match.name} below.`
          : `Your picks are in. If ${match.name} hearts one you hearted, it’s the spot.`}</Typography>}
      <SuggestBar partner={match.name} onSuggest={suggest} />
    </>}
    {(plan.place || !top) && (plan.ranking
      ? <Typography color="muted">{plan.partner.ranked ? 'You both picked your times.' : `Your time is in. Waiting for ${match.name} to confirm theirs.`}</Typography>
      : <TimeRanker times={plan.times} busy={times.busy}
        onSubmit={ranking => void times.mutate<Meet>(`/meet/${match.userId}/times`, 'PUT', { ranking })} />)}
    <Feedback error={error || times.error} />
  </View>;
}

const PURPLE = stan.accent;
const NOPE = '#e8553f';
const YES = '#2fae66';
const motion = ReduceMotion.System;
const fly = { duration: 220, easing: easeOut, reduceMotion: motion };
// Each spot gets its own colour, the same on every phone. It shows while the spot's photo loads.
const tones = [['#7a6cf5', '#2a1f6b'], ['#f2853f', '#5c1d16'], ['#33aec2', '#0f2c3d'], ['#ec5a8f', '#3b1238'], ['#9cc95a', '#1d3a1a']] as const;
const toneOf = (name: string) => tones[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % tones.length];

function SpotCard({ spot, label, more, onVote }: { spot: MeetPlace; label: string; more: boolean; onVote: (vote: Vote) => void }) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const pop = useSharedValue(0);
  const done = useSharedValue(false);
  // Thumbs up flies right, pass flies left, and a heart pops on the card before it lifts away.
  const fling = (vote: Vote) => {
    'worklet';
    if (done.value) return;
    done.value = true;
    const finish = () => scheduleOnRN(onVote, vote);
    if (vote === 'heart') {
      pop.value = withTiming(1, { duration: 320, easing: easeOut, reduceMotion: motion });
      y.value = withDelay(380, withTiming(-720, fly, finish));
    } else {
      x.value = withTiming(vote === 'like' ? 480 : -480, fly, finish);
    }
  };
  // Sideways drags swipe the card; vertical ones still scroll the page.
  const pan = usePanGesture({
    activeOffsetX: [-10, 10],
    failOffsetY: [-14, 14],
    // Once a vote is on its way out, a drag can't take the card back.
    onUpdate: ({ translationX }) => { if (!done.value) x.value = translationX; },
    onDeactivate: ({ translationX, velocityX, canceled }) => {
      if (done.value) return;
      // A drag the system interrupts never votes. The card springs back at the speed it was let go.
      if (!canceled && (Math.abs(translationX) > 110 || Math.abs(velocityX) > 900)) fling(translationX + velocityX * 0.1 > 0 ? 'like' : 'pass');
      else x.value = withSpring(0, { velocity: velocityX, reduceMotion: motion });
    },
  });
  const doubleTap = useTapGesture({ numberOfTaps: 2, onActivate: () => fling('heart') });
  const gesture = useSimultaneousGestures(pan, doubleTap);
  const card = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${x.value / 24}deg` }] }));
  const yes = useAnimatedStyle(() => ({ opacity: Math.min(Math.max(x.value / 90, 0), 1) }));
  const nope = useAnimatedStyle(() => ({ opacity: Math.min(Math.max(-x.value / 90, 0), 1) }));
  const heart = useAnimatedStyle(() => ({
    opacity: interpolate(pop.value, [0, 0.15], [0, 1], 'clamp'),
    transform: [{ scale: interpolate(pop.value, [0, 0.6, 1], [0.85, 1.15, 1]) }],
  }));
  const [from, to] = toneOf(spot.name);

  return <View className="gap-4">
    <Typography type="body-sm" color="muted">{label}</Typography>
    <View>
      {more && <View style={[styles.card, styles.under]} />}
      <GestureDetector gesture={gesture}>
        <Animated.View style={[styles.card, card]} accessible accessibilityHint="Double-tap to heart" onAccessibilityTap={() => fling('heart')}
          accessibilityLabel={[spot.name, spot.address, spot.why].filter(Boolean).join('. ')}>
          <LinearGradient colors={[from, to, '#0c0a18']} locations={[0, 0.62, 1]} style={StyleSheet.absoluteFill} />
          <View style={styles.watermark} pointerEvents="none"><MapPin size={180} color="rgba(255,255,255,0.09)" aria-hidden /></View>
          {!!spot.imageUrl && <>
            <Image source={{ uri: spot.imageUrl }} resizeMode="cover" style={StyleSheet.absoluteFill} />
            {/* Darkens the lower half so the name reads on any photo. */}
            <LinearGradient colors={['rgba(12,10,24,0)', 'rgba(12,10,24,0.9)']} locations={[0.35, 0.85]} style={StyleSheet.absoluteFill} />
          </>}
          <View style={styles.chip}>
            <Typography type="body-sm" weight="semibold" style={styles.light}>
              {spot.suggestedBy ? `Suggested by ${spot.suggestedBy}` : 'Connectly’s pick'}
            </Typography>
          </View>
          <View style={styles.body}>
            <Typography.Heading type="h3" numberOfLines={2} style={styles.light}>{spot.name}</Typography.Heading>
            {spot.address ? <View className="flex-row items-center gap-1.5">
              <MapPin size={14} color="rgba(255,255,255,0.75)" aria-hidden />
              <Typography type="body-sm" numberOfLines={1} className="min-w-0 flex-1" style={styles.soft}>{spot.address}</Typography>
            </View> : null}
            {spot.why ? <Typography numberOfLines={3} style={styles.soft}>{spot.why}</Typography> : null}
          </View>
          <Animated.View style={[styles.stamp, { left: 16, backgroundColor: YES }, yes]} pointerEvents="none">
            <ThumbsUp size={22} color="#fff" aria-hidden />
          </Animated.View>
          <Animated.View style={[styles.stamp, { right: 16, backgroundColor: NOPE }, nope]} pointerEvents="none">
            <ThumbsDown size={22} color="#fff" aria-hidden />
          </Animated.View>
          <Animated.View style={[styles.pop, heart]} pointerEvents="none">
            <Heart size={110} color="#fff" fill="#fff" aria-hidden />
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
    <View className="flex-row items-center justify-center gap-6">
      <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel={`Thumbs down on ${spot.name}`}
        onPress={() => fling('pass')} style={[styles.round, { backgroundColor: NOPE }]}>
        <ThumbsDown size={26} color="#fff" aria-hidden />
      </PressableFeedback>
      <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel={`Heart ${spot.name}`}
        onPress={() => fling('heart')} style={[styles.round, styles.big, { backgroundColor: PURPLE }]}>
        <Heart size={30} color="#fff" fill="#fff" aria-hidden />
      </PressableFeedback>
      <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel={`Thumbs up on ${spot.name}`}
        onPress={() => fling('like')} style={[styles.round, { backgroundColor: YES }]}>
        <ThumbsUp size={26} color="#fff" aria-hidden />
      </PressableFeedback>
    </View>
  </View>;
}

// Older iOS 26 betas lack the glass API, so check both before asking for Liquid Glass.
const liquid = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/** A Liquid Glass field: the typed spot lands on top of the other person's cards, already hearted by you. */
function SuggestBar({ partner, onSuggest }: { partner: string; onSuggest: (name: string) => Promise<boolean> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = text.trim().length >= 2 && !busy;
  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    if (await onSuggest(text.trim())) setText('');
    setBusy(false);
  };
  return <GlassView glassEffectStyle="regular" colorScheme="light" isInteractive style={[styles.suggest, !liquid && styles.frosted]}>
    <MapPin size={18} color={PURPLE} aria-hidden />
    <TextInput value={text} onChangeText={setText} onSubmitEditing={() => void submit()} editable={!busy} maxLength={80}
      placeholder="Suggest a place…" placeholderTextColor={stan.faint} accessibilityLabel="Suggest a place"
      accessibilityHint={`Adds it to ${partner}’s cards, hearted by you`}
      returnKeyType="send" submitBehavior="blurAndSubmit" style={styles.suggestInput} />
    {busy ? <ActivityIndicator color={PURPLE} style={styles.send} />
      : ready && <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel="Suggest"
        onPress={() => void submit()} hitSlop={4} style={[styles.send, styles.sendOn]}>
        <ArrowUp size={18} color="#fff" aria-hidden />
      </PressableFeedback>}
  </GlassView>;
}

function TimeRanker({ times, busy, onSubmit }: { times: string[]; busy: boolean; onSubmit: (ranking: number[]) => void }) {
  const [order, setOrder] = useState<number[]>([]);
  const [ranking, setRanking] = useState(false);
  // Confirming takes the times in the order they came, earliest first, so two people who both confirm meet at the first one.
  if (!ranking) return <View className="gap-2">
    <Typography weight="semibold">Connectly suggests {dateTime(times[0], TORONTO)}</Typography>
    <Typography type="body-sm" color="muted">It’s the first hour your calendars both have free.</Typography>
    <Button disabled={busy} onClick={() => onSubmit(times.map((_, index) => index))}>Confirm this time</Button>
    {times.length > 1 && <Button tone="ghost" disabled={busy} onClick={() => setRanking(true)}>Rank other times</Button>}
  </View>;
  return <View className="gap-2">
    <Typography weight="semibold">Rank the times that suit you</Typography>
    <Typography type="body-sm" color="muted">You’re both free at all of these. Tap them from most to least convenient.</Typography>
    {times.map((at, index) => {
      const rank = order.indexOf(index);
      return <Pressable key={at} accessibilityRole="button" accessibilityState={{ selected: rank >= 0 }}
        accessibilityLabel={`${dateTime(at, TORONTO)}${rank >= 0 ? `, choice ${rank + 1}` : ''}`}
        onPress={() => setOrder(rank >= 0 ? order.filter(item => item !== index) : [...order, index])}
        style={({ pressed }) => [styles.time, rank >= 0 && styles.picked, pressed && styles.timePressed]}>
        <View style={[styles.rank, rank >= 0 && styles.ranked]}>
          {rank >= 0 && <Typography weight="semibold" style={{ color: '#fff' }}>{rank + 1}</Typography>}
        </View>
        <Typography className="min-w-0 flex-1">{dateTime(at, TORONTO)}</Typography>
      </Pressable>;
    })}
    <Button disabled={busy || !order.length} onClick={() => onSubmit(order)}>Lock in my times</Button>
  </View>;
}

const styles = StyleSheet.create({
  count: { fontVariant: ['tabular-nums'] },
  card: {
    height: 420, overflow: 'hidden', justifyContent: 'flex-end', borderRadius: 28, borderCurve: 'continuous', backgroundColor: '#0c0a18',
    shadowColor: '#1d1a2b', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  under: { position: 'absolute', left: 12, right: 12, top: 10, bottom: -10, opacity: 0.35 },
  watermark: { position: 'absolute', top: 36, right: -28, transform: [{ rotate: '12deg' }] },
  chip: { position: 'absolute', top: 16, left: 16, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(12,10,24,0.55)' },
  body: { gap: 6, padding: 22 },
  light: { color: '#fff' },
  soft: { color: 'rgba(255,255,255,0.78)' },
  stamp: { position: 'absolute', top: 64, width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  pop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  // PressableFeedback clips its contents, which would cut this shadow off.
  round: {
    width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', overflow: 'visible',
    shadowColor: '#1d1a2b', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  big: { width: 72, height: 72, borderRadius: 36 },
  suggest: { minHeight: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 18, paddingRight: 6 },
  // Without Liquid Glass, a frosted white stands in.
  frosted: { backgroundColor: 'rgba(255, 255, 255, 0.82)', borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(25, 22, 53, 0.12)', boxShadow: '0 6px 24px rgba(25, 22, 53, 0.12)' },
  suggestInput: { flex: 1, minHeight: 44, color: stan.ink, fontSize: 16, fontWeight: '500', borderWidth: 0, outlineWidth: 0 },
  send: { width: 40, height: 40 },
  sendOn: { borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: PURPLE },
  match: { gap: 6, padding: 16, borderRadius: 16, borderCurve: 'continuous', backgroundColor: stan.tint },
  photo: { height: 160, borderRadius: 12, borderCurve: 'continuous', backgroundColor: stan.tintLine },
  time: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, borderRadius: 12, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: stan.tintLine },
  picked: { borderColor: stan.accent, backgroundColor: stan.tint },
  timePressed: { backgroundColor: stan.tint },
  rank: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: stan.tintLine, alignItems: 'center', justifyContent: 'center' },
  ranked: { borderColor: stan.accent, backgroundColor: stan.accent },
});
