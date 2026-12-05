import Constants from 'expo-constants';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { openAuthSessionAsync } from 'expo-web-browser';
import { Typography } from 'heroui-native/text';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Meet, MeetPlace, MeetPlan } from '../../web/lib/contracts/meet';
import type { CircleDirectory, Me } from '../../web/lib/contracts/member';
import { Field, Form, Input } from '../ui/Form';
import { Avatar, Button, Empty, Feedback, Loading, PageHeading, Panel, ReadError, SourceLink } from '../ui/Kit';
import { CalendarDays, Handshake, Heart, MapPin, Play, Sparkles, X } from '../ui/icons';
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
    style={[videoFrame.frame, { borderRadius: 16 }]}>
    <View style={videoFrame.play}><Play size={30} color="#fff" fill="#fff" aria-hidden /></View>
  </Pressable>;
}

function Person({ name, handle, children }: { name: string; handle: string | null; children?: ReactNode }) {
  return <View className="flex-row items-center gap-3">
    <Avatar name={name} />
    <View className="min-w-0 flex-1 gap-0.5">
      <Typography weight="semibold" numberOfLines={1}>{name}</Typography>
      {handle && <Typography type="body-sm" color="muted" numberOfLines={1}>@{handle}</Typography>}
    </View>
    {children}
  </View>;
}

export function MeetPage({ me, active }: { me: Me; active: boolean }) {
  const read = useRead<Meet>(active ? '/meet' : null);
  const circle = useRead<CircleDirectory>(active ? '/circle' : null);
  const action = useAction();
  const { request, refresh } = useRuntime();
  const data = read.data;
  const working = data?.received.some(item => item.pitch.video === 'pending' || !item.pitch.ideas)
    || data?.matches.some(match => match.plan?.status === 'scheduling' || match.plan?.status === 'choosing');

  useEffect(() => {
    if (!active || !working) return;
    const timer = setInterval(read.refresh, 6000);
    return () => clearInterval(timer);
  }, [active, read.refresh, working]);

  const want = (userId: string, value: boolean, message?: string) =>
    action.mutate<Meet>(`/meet/${userId}`, 'PUT', { want: value }, message);
  const connectCalendar = () => action.run(async () => {
    const verifier = `${requestUuid()}${requestUuid()}`;
    const challenge = await digestStringAsync(CryptoDigestAlgorithm.SHA256, verifier);
    const { url } = await request<{ url: string }>('/meet/calendar', 'POST', { challenge });
    const result = await openAuthSessionAsync(url, 'stanconnect://meet');
    const ticket = result.type === 'success' ? /[?&]calendar=([0-9a-f-]{36})(?:&|$)/i.exec(result.url)?.[1] : undefined;
    if (!ticket) throw new Error('Google Calendar wasn’t connected. Try again.');
    await request<Meet>('/meet/settings', 'PUT', { calendar: { ticket, verifier } });
    refresh();
  }, 'Google Calendar connected.');

  if (read.error) return <ReadError error={read.error} retry={read.refresh} />;
  if (!data) return <Loading />;
  const busy = new Set([...data.matches, ...data.received].map(item => item.userId));
  const people = (circle.data?.members ?? []).filter(member => member.userId !== me.userId && !busy.has(member.userId));
  const ready = data.calendar && data.origin;
  const planning = data.matches.find(match => match.plan?.status !== 'planned');

  return <>
    <PageHeading title="Meet" description="Creators who want to meet you, and the ones you’d like to meet." />
    <ConnectlySays message={data.received.length > 1 ? `${data.received.length} creators want to meet you. Watch their intros below.`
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
      <Person name={match.name} handle={match.handle} />
      <MatchPlan match={match} ready={Boolean(ready)} />
    </Panel>)}

    {data.received.map(item => <Panel key={item.userId}>
      <Person name={item.name} handle={item.handle} />
      <Typography weight="semibold">{item.name} wants to meet you</Typography>
      {item.pitch.video === 'ready' && item.pitch.videoUrl ? <PitchVideo url={item.pitch.videoUrl} />
        : item.pitch.video === 'pending' && <Typography color="muted">Connectly is cutting {item.name}’s Montage Pitch…</Typography>}
      {item.pitch.ideas ? <View className="gap-2">
        <Typography weight="semibold">How {item.name} could fit in your videos</Typography>
        {item.pitch.ideas.map(idea => <View key={idea.title} className="flex-row gap-2">
          <Sparkles size={16} color="#5141ca" aria-hidden />
          <Typography className="min-w-0 flex-1"><Typography weight="semibold">{idea.title}. </Typography>{idea.detail}</Typography>
        </View>)}
      </View> : <Typography color="muted">Connectly is writing collab ideas…</Typography>}
      <View className="gap-2">
        <Button disabled={action.busy} onClick={() => void want(item.userId, true, `You and ${item.name} both want to meet.`)}>Want to Meet</Button>
        <Button tone="ghost" disabled={action.busy} onClick={() => void want(item.userId, false)}>Not now</Button>
      </View>
    </Panel>)}

    {people.length > 0 ? <Panel title="Creators in your circle">
      {people.map(member => {
        const sent = data.sent.includes(member.userId);
        return <Person key={member.userId} name={member.displayName} handle={null}>
          <Button tone={sent ? 'secondary' : 'primary'} disabled={action.busy}
            onClick={() => void want(member.userId, !sent, sent ? undefined : `Connectly is sending ${member.displayName} your Montage Pitch.`)}>
            {sent ? 'Requested' : 'Want to Meet'}
          </Button>
        </Person>;
      })}
    </Panel> : data.matches.length + data.received.length === 0 && (circle.error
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
      <CalendarDays size={16} color="#625d72" aria-hidden />
      <Typography className="min-w-0 flex-1">{dateTime(plan.startAt, TORONTO)} · 1 hour</Typography>
    </View>
    {plan.place ? <>
      <View className="flex-row items-center gap-2">
        <MapPin size={16} color="#625d72" aria-hidden />
        <Typography className="min-w-0 flex-1">{plan.place.name}, {plan.place.address}</Typography>
      </View>
      <Typography type="body-sm" color="muted">{plan.place.why}</Typography>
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

/** Swipe spots until you both heart the same one, then rank the times. */
function Choosing({ match, plan }: { match: Meet['matches'][number]; plan: MeetPlan }) {
  const { request, refresh } = useRuntime();
  const times = useAction();
  const [gone, setGone] = useState<string[]>([]);
  const [error, setError] = useState('');
  const queue = useRef(Promise.resolve());
  const deck = plan.deck.filter(spot => !gone.includes(spot.name));
  const top = deck[0];

  // One swipe at a time: the server rewrites this person's whole list of hearts.
  const swipe = (name: string, heart: boolean) => {
    setGone(list => [...list, name]);
    setError('');
    queue.current = queue.current
      .then(() => request<Meet>(`/meet/${match.userId}/place`, 'PUT', { name, heart }))
      .then(() => {}, cause => { setGone(list => list.filter(item => item !== name)); setError(errorMessage(cause)); })
      .finally(refresh);
  };

  return <View className="gap-4">
    {plan.place ? <Animated.View entering={ZoomIn.springify().reduceMotion(ReduceMotion.System)} style={styles.match}>
      <View className="flex-row items-center gap-2">
        <Heart size={18} color={PINK} fill={PINK} aria-hidden />
        <Typography weight="semibold" className="min-w-0 flex-1">It’s a match! You and {match.name} both hearted</Typography>
      </View>
      <Typography.Heading type="h4">{plan.place.name}</Typography.Heading>
      <Typography type="body-sm" color="muted">{plan.place.address}</Typography>
      <SourceLink url={plan.place.mapsUrl}>Open in Maps</SourceLink>
    </Animated.View>
      : top ? <SpotCard key={top.name} spot={top} more={deck.length > 1} onSwipe={heart => swipe(top.name, heart)}
        label={`Heart the spots that are a vibe. ${deck.length} left.`} />
      : <Typography color="muted">{plan.deck.length > deck.length ? 'Checking for a match…'
        : plan.partner.swiped ? `Connectly couldn’t find spots this time. Choose a café with ${match.name}.`
        : `Your hearts are in. If ${match.name} hearts one of them too, it’s the spot.`}</Typography>}
    {(plan.place || !top) && (plan.ranking
      ? <Typography color="muted">{plan.partner.ranked ? 'You both ranked your times.' : `Your times are in. Waiting for ${match.name} to rank theirs.`}</Typography>
      : <TimeRanker times={plan.times} busy={times.busy}
        onSubmit={ranking => void times.mutate<Meet>(`/meet/${match.userId}/times`, 'PUT', { ranking })} />)}
    <Feedback error={error || times.error} />
  </View>;
}

const PINK = '#e0407b';
const fly = { duration: 200, reduceMotion: ReduceMotion.System };

function SpotCard({ spot, label, more, onSwipe }: { spot: MeetPlace; label: string; more: boolean; onSwipe: (heart: boolean) => void }) {
  const x = useSharedValue(0);
  const done = useSharedValue(false);
  const fling = (heart: boolean) => {
    'worklet';
    if (done.value) return;
    done.value = true;
    x.value = withTiming(heart ? 480 : -480, fly, () => scheduleOnRN(onSwipe, heart));
  };
  // Sideways drags swipe the card; vertical ones still scroll the page.
  const pan = usePanGesture({
    activeOffsetX: [-10, 10],
    failOffsetY: [-14, 14],
    onUpdate: ({ translationX }) => { x.value = translationX; },
    onDeactivate: ({ translationX, velocityX }) => {
      if (Math.abs(translationX) > 110 || Math.abs(velocityX) > 900) fling(translationX + velocityX * 0.1 > 0);
      else x.value = withSpring(0, { reduceMotion: ReduceMotion.System });
    },
  });
  const card = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { rotate: `${x.value / 24}deg` }] }));
  const vibe = useAnimatedStyle(() => ({ opacity: Math.min(Math.max(x.value / 90, 0), 1) }));
  const nope = useAnimatedStyle(() => ({ opacity: Math.min(Math.max(-x.value / 90, 0), 1) }));

  return <View className="gap-4">
    <Typography type="body-sm" color="muted">{label}</Typography>
    <View>
      {more && <View style={[styles.card, styles.under]} />}
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.card, card]} accessible accessibilityLabel={`${spot.name}, ${spot.address}. ${spot.why}`}>
          <Typography.Heading type="h4">{spot.name}</Typography.Heading>
          <View className="flex-row items-center gap-2">
            <MapPin size={15} color="#625d72" aria-hidden />
            <Typography type="body-sm" color="muted" className="min-w-0 flex-1">{spot.address}</Typography>
          </View>
          <Typography>{spot.why}</Typography>
          <Animated.View style={[styles.stamp, { left: 14, borderColor: PINK }, vibe]} pointerEvents="none">
            <Heart size={22} color={PINK} fill={PINK} aria-hidden />
          </Animated.View>
          <Animated.View style={[styles.stamp, { right: 14, borderColor: '#625d72' }, nope]} pointerEvents="none">
            <X size={22} color="#625d72" aria-hidden />
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
    <View className="flex-row justify-center gap-8">
      <Pressable accessibilityRole="button" accessibilityLabel={`Pass on ${spot.name}`} onPress={() => fling(false)} style={styles.round}>
        <X size={26} color="#625d72" aria-hidden />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Heart ${spot.name}`} onPress={() => fling(true)}
        style={[styles.round, { backgroundColor: PINK, borderColor: PINK }]}>
        <Heart size={26} color="#fff" fill="#fff" aria-hidden />
      </Pressable>
    </View>
  </View>;
}

function TimeRanker({ times, busy, onSubmit }: { times: string[]; busy: boolean; onSubmit: (ranking: number[]) => void }) {
  const [order, setOrder] = useState<number[]>([]);
  return <View className="gap-2">
    <Typography weight="semibold">Rank the times that suit you</Typography>
    <Typography type="body-sm" color="muted">You’re both free at all of these. Tap them from most to least convenient.</Typography>
    {times.map((at, index) => {
      const rank = order.indexOf(index);
      return <Pressable key={at} accessibilityRole="button" accessibilityState={{ selected: rank >= 0 }}
        accessibilityLabel={`${dateTime(at, TORONTO)}${rank >= 0 ? `, choice ${rank + 1}` : ''}`}
        onPress={() => setOrder(rank >= 0 ? order.filter(item => item !== index) : [...order, index])}
        style={[styles.time, rank >= 0 && styles.picked]}>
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
  card: {
    gap: 10, minHeight: 190, padding: 20, paddingTop: 56, borderRadius: 20, borderWidth: 1, borderColor: '#e7e4ef',
    backgroundColor: '#fff', shadowColor: '#1d1a2b', shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 3,
  },
  under: { position: 'absolute', left: 10, right: 10, top: 8, bottom: -8, opacity: 0.6 },
  stamp: { position: 'absolute', top: 14, width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  round: {
    width: 60, height: 60, borderRadius: 30, borderWidth: 1, borderColor: '#e7e4ef', backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center',
  },
  match: { gap: 6, padding: 16, borderRadius: 16, backgroundColor: '#fdecf3' },
  time: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: '#e7e4ef' },
  picked: { borderColor: '#5141ca', backgroundColor: '#f3f1fc' },
  rank: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: '#c9c5d6', alignItems: 'center', justifyContent: 'center' },
  ranked: { borderColor: '#5141ca', backgroundColor: '#5141ca' },
});
