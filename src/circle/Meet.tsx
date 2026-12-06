import { palette, stan, type } from '../ui/theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { openAuthSessionAsync } from 'expo-web-browser';
import { PressableFeedback } from 'heroui-native/pressable-feedback';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { montageStyles, tieLabel, tieScore, type Meet, type MeetPitch, type MeetPlace, type MeetPlan } from '../../web/lib/contracts/meet';
import type { CircleDirectory, Me } from '../../web/lib/contracts/member';
import { Field, Form, Input } from '../ui/Form';
import { Avatar, Button, Empty, Feedback, Loading, ReadError, SourceLink } from '../ui/Kit';
import { ArrowUp, ArrowUpRight, CalendarDays, Check, Handshake, Heart, Lock, MapPin, Play, ThumbsDown, ThumbsUp } from '../ui/icons';
import { buttonFeedback, easeOut, settleIn } from '../ui/nativeMotion';
import { ConnectlySays } from './Connectly';
import { videoFrame } from './InstagramVideo';
import { Segments, TabPage, usePullRefresh } from './TabPage';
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

/** A Montage Pitch before it plays: an indigo cover that names whose montage it is. */
function PitchVideo({ url, name }: { url: string; name: string }) {
  const [playing, setPlaying] = useState(false);
  if (playing) return <Suspense fallback={<View style={videoFrame.frame}><ActivityIndicator color="#fff" /></View>}>
    <InlineVideo url={url} />
  </Suspense>;
  return <Pressable accessibilityRole="button" accessibilityLabel="Play Montage Pitch" onPress={() => setPlaying(true)} style={videoFrame.frame}>
    {({ pressed }) => <>
      <LinearGradient colors={[PURPLE, '#2b2a7a', stan.ink]} locations={[0, 0.55, 1]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill} />
      <View style={[videoFrame.play, pressed && { opacity: 0.6 }]}><Play size={28} color="#fff" fill="#fff" aria-hidden style={{ marginLeft: 3 }} /></View>
      <View style={styles.pitchCaption} pointerEvents="none">
        <Text style={styles.pitchOverline}>Montage Pitch</Text>
        <Text style={styles.pitchName} numberOfLines={2}>{name}</Text>
      </View>
    </>}
  </Pressable>;
}

function Person({ name, handle, note, children }: { name: string; handle: string | null; note?: string | null; children?: ReactNode }) {
  return <View style={styles.person}>
    <Avatar name={name} size={48} />
    <View style={styles.personText}>
      <Text style={styles.personName} numberOfLines={1}>{name}</Text>
      {(handle || note) && <Text style={styles.personNote} numberOfLines={2}>{[handle && `@${handle}`, note].filter(Boolean).join(' · ')}</Text>}
    </View>
    {children}
  </View>;
}

/** The montage Connectly cut of someone, and how they could fit in your videos. */
function Pitch({ name, pitch }: { name: string; pitch: MeetPitch }) {
  return <>
    {pitch.video === 'ready' && pitch.videoUrl ? <PitchVideo url={pitch.videoUrl} name={name} />
      : pitch.video === 'pending' && <Text style={styles.muted}>Connectly is cutting {name}’s Montage Pitch…</Text>}
    {pitch.ideas ? <View style={styles.ideas}>
      <Text style={styles.ideasTitle}>How {name} could fit in your videos</Text>
      {pitch.ideas.map((idea, index) => <View key={idea.title} style={styles.idea}>
        <Text style={[type.figure, styles.ideaNumber]}>{index + 1}</Text>
        <Text style={styles.ideaText}><Text style={styles.strong}>{idea.title}. </Text>{idea.detail}</Text>
      </View>)}
    </View> : <Text style={styles.muted}>Connectly is writing collab ideas…</Text>}
  </>;
}

/** A part of the page: a title in the brand face over its content, parted from the one above by a hairline. */
function Section({ title, description, first = false, children }: { title?: string; description?: string; first?: boolean; children: ReactNode }) {
  return <View style={[styles.section, !first && styles.sectionRule]}>
    {(title || description) && <View style={styles.sectionHead}>
      {title && <Text style={type.section} accessibilityRole="header">{title}</Text>}
      {description && <Text style={styles.muted}>{description}</Text>}
    </View>}
    {children}
  </View>;
}

/** Want to Meet beside Not now: the yes is the wider of the two. */
function Answer({ busy, onYes, onNo }: { busy: boolean; onYes: () => void; onNo: () => void }) {
  return <View style={styles.answer}>
    <View style={styles.answerNo}><Button tone="secondary" disabled={busy} onClick={onNo}>Not now</Button></View>
    <View style={styles.answerYes}><Button disabled={busy} onClick={onYes}>Want to Meet</Button></View>
  </View>;
}

export function MeetPage({ me, active }: { me: Me; active: boolean }) {
  const read = useRead<Meet>(active ? '/meet' : null);
  const circle = useRead<CircleDirectory>(active ? '/circle' : null);
  const action = useAction();
  const { request, refresh, navigate } = useRuntime();
  const data = read.data;
  const pull = usePullRefresh(data ?? read.error, () => { read.refresh(); circle.refresh(); });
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

  if (read.error) return <TabPage title="Meet" wash="mint"><View style={styles.pad}><ReadError error={read.error} retry={read.refresh} /></View></TabPage>;
  if (!data) return <TabPage title="Meet" wash="mint"><View style={styles.pad}><Loading /></View></TabPage>;
  const suggested = data.suggested ?? [];
  const busy = new Set([...data.matches, ...data.received, ...suggested].map(item => item.userId));
  const ties = new Map(data.ties.map(tie => [tie.userId, tie]));
  // People you're tied to through contacts or shared inspiration come first.
  const people = (circle.data?.members ?? []).filter(member => member.userId !== me.userId && !busy.has(member.userId))
    .sort((a, b) => tieScore(ties.get(b.userId)) - tieScore(ties.get(a.userId)));
  const ready = data.calendar && data.origin;
  const planning = data.matches.find(match => match.plan?.status !== 'planned');
  const planned = data.matches.filter(match => match.plan?.status === 'planned' && match.plan.startAt);
  const open = data.matches.filter(match => !planned.includes(match));
  let sections = 0;
  const first = () => sections++ === 0;

  return <TabPage title="Meet" wash="mint" refreshControl={pull}>
    <Text lineBreakStrategyIOS="push-out" style={[styles.muted, styles.lead]}>Creators who want to meet you, and the ones you’d like to meet.</Text>
    <View style={styles.connectly}>
      <ConnectlySays message={suggested[0] ? `${suggested[0].name} just joined @${suggested[0].group}’s Inspo Group. I cut a montage so you can see their work.`
        : data.received.length > 1 ? `${data.received.length} creators want to meet you. Watch their intros below.`
        : data.received[0] ? `${data.received[0].name} wants to meet you. I cut their intro video for you.`
        : planning ? `You and ${planning.name} both want to meet! Let’s find a time and a spot.`
        : people.length ? 'I’m watching your circle for creators you’d click with. Tap Want to Meet and I’ll send them your intro.'
        : 'I’m keeping watch for creators you’d click with. I’ll ping you when I spot one.'} />
    </View>
    {(action.busy || !!action.error || !!action.success) && <View style={styles.pad}><Feedback {...action} /></View>}

    {planned.map(match => <View key={match.userId} style={styles.pad}><Meetup match={match} /></View>)}

    {data.matches.length > 0 && !ready && <Section first={first()} title="Plan your meetups"
      description="Connectly finds hours you’re both free and spots between you. Then you both swipe and rank.">
      <View style={styles.step}>
        <View style={styles.stepIcon}><CalendarDays size={20} color={PURPLE} aria-hidden /></View>
        <View style={styles.stepBody}>
          <Text style={styles.strong}>Google Calendar</Text>
          {!data.calendar && (data.calendarAvailable
            ? <Button disabled={action.busy} onClick={() => void connectCalendar()}>Connect Google Calendar</Button>
            : <Text style={styles.muted}>Calendar connections aren’t set up yet.</Text>)}
          {data.calendar && <Text style={styles.done}>Google Calendar connected.</Text>}
        </View>
      </View>
      <View style={styles.step}>
        <View style={styles.stepIcon}><MapPin size={20} color={PURPLE} aria-hidden /></View>
        <View style={styles.stepBody}>
          <Form onSubmit={async values => {
            await action.mutate<Meet>('/meet/settings', 'PUT', { origin: stringValue(values, 'origin') });
          }}>
            <Field label="Where will you be coming from?" hint="A neighbourhood or intersection is enough.">
              <Input name="origin" defaultValue={data.origin ?? ''} placeholder="Queen and Ossington" required maxLength={120} />
            </Field>
            <Button type="submit" tone="secondary" disabled={action.busy}>Save starting point</Button>
          </Form>
        </View>
      </View>
    </Section>}

    {open.map(match => <Section key={match.userId} first={first()}>
      <Person name={match.name} handle={match.handle} />
      <View style={styles.private}>
        <Lock size={13} color={stan.faint} aria-hidden />
        <Text style={styles.privateText}>Private · only you and {match.name} see this plan</Text>
      </View>
      <MatchPlan match={match} ready={Boolean(ready)} />
    </Section>)}

    {suggested.map(item => <Section key={item.userId} first={first()}>
      <Person name={item.name} handle={item.handle} note={`New in @${item.group}’s Inspo Group, which you’re in too`} />
      <Text style={type.section}>Connectly thinks you’d click with {item.name}</Text>
      <Pitch name={item.name} pitch={item.pitch} />
      <Answer busy={action.busy} onNo={() => void want(item.userId, false)}
        onYes={() => void want(item.userId, true, `Connectly is sending ${item.name} your Montage Pitch.`)} />
    </Section>)}

    {data.received.map(item => <Section key={item.userId} first={first()}>
      <Person name={item.name} handle={item.handle} />
      <Text style={type.section}>{item.name} wants to meet you</Text>
      <Pitch name={item.name} pitch={item.pitch} />
      <Answer busy={action.busy} onNo={() => void want(item.userId, false)}
        onYes={() => void want(item.userId, true, `You and ${item.name} both want to meet.`)} />
    </Section>)}

    {/* Below everything waiting on an answer, so a new pitch is the first thing on the page. */}
    <Section first={first()} title="Your Montage Pitch" description="Pick the look Connectly cuts your intro video in. It applies to pitches you send from now on.">
      <Segments radio value={data.montageStyle} disabled={action.busy}
        options={montageStyles.map(style => ({ value: style, label: style[0].toUpperCase() + style.slice(1) }))}
        onChange={style => void action.mutate<Meet>('/meet/settings', 'PUT', { montageStyle: style })} />
    </Section>

    {people.length > 0 ? <Section first={first()} title="Creators in your circle">
      <View role="list">
        {people.map((member, index) => {
          const sent = data.sent.includes(member.userId);
          return <View key={member.userId}>
            {index > 0 && <View style={styles.rule} />}
            <View style={styles.member}>
              <Person name={member.displayName} handle={null} note={tieLabel(ties.get(member.userId))}>
                <PressableFeedback animation={buttonFeedback} accessibilityRole="button" isDisabled={action.busy}
                  accessibilityState={{ selected: sent }}
                  onPress={() => void want(member.userId, !sent, sent ? undefined : `Connectly is sending ${member.displayName} your Montage Pitch.`)}
                  style={[styles.ask, sent && styles.asked]}>
                  {sent && <Check size={15} color={PURPLE} strokeWidth={2.75} aria-hidden />}
                  <Text style={[styles.askText, sent && styles.askedText]}>{sent ? 'Requested' : 'Want to Meet'}</Text>
                </PressableFeedback>
              </Person>
            </View>
          </View>;
        })}
      </View>
    </Section> : data.matches.length + data.received.length + suggested.length === 0 && <View style={styles.pad}>{circle.error
      ? <ReadError error={circle.error} retry={circle.refresh} />
      : circle.data ? <Empty icon={Handshake} title="No one to meet yet" description="Creators appear here when they join your circle." />
      : <Loading />}</View>}
  </TabPage>;
}

const calendarDay = new Intl.DateTimeFormat('en-CA', { timeZone: TORONTO });

/** How soon a meetup is, as a glance: in 20 min, today, tomorrow, in 3 days. Nothing once it's an hour past. */
function countdown(startAt: string) {
  const start = Date.parse(startAt);
  const minutes = Math.round((start - Date.now()) / 60_000);
  if (!Number.isFinite(minutes) || minutes <= -60) return null;
  if (minutes <= 0) return 'Happening now';
  if (minutes < 60) return `In ${minutes} min`;
  // Calendar days in Toronto, so 11 p.m. to 9 a.m. is "tomorrow" and not "today".
  const days = Math.round((Date.parse(calendarDay.format(start)) - Date.parse(calendarDay.format(Date.now()))) / 86_400_000);
  return days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
}

/** A meetup that's set, as a ticket: the spot's photo, who, when and where, and the way there. */
function Meetup({ match }: { match: Meet['matches'][number] }) {
  const plan = match.plan;
  const [failed, setFailed] = useState(false);
  if (!plan?.startAt) return null;
  const place = plan.place;
  const soon = countdown(plan.startAt);
  return <View style={styles.ticket}>
    {place?.imageUrl && !failed ? <View style={styles.ticketPhoto}>
      <Image source={{ uri: place.imageUrl }} onError={() => setFailed(true)} accessibilityLabel={`Photo of ${place.name}`} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(25,22,53,0)', stan.ink]} locations={[0.4, 1]} style={StyleSheet.absoluteFill} />
    </View> : <LinearGradient colors={[PURPLE, stan.ink]} style={styles.ticketBand} />}
    {soon && <View style={[styles.ticketSoon, !(place?.imageUrl && !failed) && styles.ticketSoonInline]}>
      <Text style={styles.ticketSoonText}>{soon}</Text>
    </View>}
    <View style={styles.ticketBody}>
      <Text style={styles.ticketOverline}>Up next</Text>
      <Text style={[type.title, styles.white]}>You’re meeting {match.name}</Text>
      <View style={styles.ticketRow}>
        <CalendarDays size={16} color="rgba(255,255,255,0.7)" aria-hidden />
        <Text style={styles.ticketText}>{dateTime(plan.startAt, TORONTO)} · 1 hour</Text>
      </View>
      {place ? <>
        <View style={styles.ticketRow}>
          <MapPin size={16} color="rgba(255,255,255,0.7)" aria-hidden />
          <Text style={styles.ticketText}>{[place.name, place.address].filter(Boolean).join(', ')}</Text>
        </View>
        {place.why ? <Text style={styles.ticketWhy}>{place.why}</Text> : null}
        {/^https?:\/\//i.test(place.mapsUrl) && <Pressable accessibilityRole="link"
          onPress={() => void Linking.openURL(place.mapsUrl).catch(() => {})}
          style={({ pressed }) => [styles.ticketMaps, pressed && { opacity: 0.7 }]}>
          <Text style={styles.ticketMapsText}>Open in Maps</Text><ArrowUpRight size={15} color={stan.ink} aria-hidden />
        </Pressable>}
      </> : <Text style={styles.ticketWhy}>Choose a café together.</Text>}
    </View>
  </View>;
}

function MatchPlan({ match, ready }: { match: Meet['matches'][number]; ready: boolean }) {
  const plan = match.plan;
  if (plan?.status === 'planned' && plan.startAt) return <Meetup match={match} />;
  if (plan?.status === 'choosing') return <Choosing match={match} plan={plan} />;
  if (plan?.status === 'scheduling') return <Text style={styles.muted}>You both want to meet. Connectly is finding times and spots between you…</Text>;
  if (plan?.status === 'failed') return <Text style={styles.muted}>Connectly couldn’t find a free hour this week. Update your starting point to try again.</Text>;
  return <Text style={styles.muted}>{ready
    ? `You both want to meet. Waiting for ${match.name} to connect their calendar.`
    : `You both want to meet. Connect your calendar so Connectly can find a time.`}</Text>;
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
      {!!plan.place.imageUrl && <Image source={{ uri: plan.place.imageUrl }} accessibilityLabel={`Photo of ${plan.place.name}`} style={styles.photo} />}
      <View style={styles.matchBody}>
        <Text style={styles.matchLead}>It’s set. You and {match.name} are meeting at</Text>
        <Text style={type.section}>{plan.place.name}</Text>
        {plan.place.address ? <Text style={styles.muted}>{plan.place.address}</Text> : null}
        <SourceLink url={plan.place.mapsUrl}>Open in Maps</SourceLink>
      </View>
    </Animated.View> : <>
      {top ? <SpotCard key={top.name} spot={top} more={deck.length > 1} onVote={choice => vote(top.name, choice)}
        label={`Double-tap the one you love. If ${match.name} hearts it too, you’re meeting there.`} />
        : <Text style={styles.muted}>{plan.deck.length > deck.length ? 'Checking for a match…'
          : plan.partner.swiped ? `Connectly couldn’t find spots this time. Suggest one to ${match.name} below.`
          : `Your picks are in. If ${match.name} hearts one you hearted, it’s the spot.`}</Text>}
      <SuggestBar partner={match.name} onSuggest={suggest} />
    </>}
    {(plan.place || !top) && (plan.ranking
      ? <Text style={styles.muted}>{plan.partner.ranked ? 'You both picked your times.' : `Your time is in. Waiting for ${match.name} to confirm theirs.`}</Text>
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
    <Text style={styles.muted}>{label}</Text>
    <View>
      {more && <View style={[styles.card, styles.under]} />}
      <GestureDetector gesture={gesture}>
        <Animated.View style={[styles.card, card]} accessible accessibilityHint="Double-tap to heart" onAccessibilityTap={() => fling('heart')}
          accessibilityLabel={[spot.name, spot.address, spot.why].filter(Boolean).join('. ')}>
          <LinearGradient colors={[from, to, '#0c0a18']} locations={[0, 0.62, 1]} style={StyleSheet.absoluteFill} />
          {!!spot.imageUrl && <>
            <Image source={{ uri: spot.imageUrl }} resizeMode="cover" style={StyleSheet.absoluteFill} />
            {/* Darkens the lower half so the name reads on any photo. */}
            <LinearGradient colors={['rgba(12,10,24,0)', 'rgba(12,10,24,0.9)']} locations={[0.35, 0.85]} style={StyleSheet.absoluteFill} />
          </>}
          <View style={styles.chip}>
            <Text style={styles.chipText}>{spot.suggestedBy ? `Suggested by ${spot.suggestedBy}` : 'Connectly’s pick'}</Text>
          </View>
          <View style={styles.body}>
            <Text numberOfLines={2} style={[type.title, styles.white]}>{spot.name}</Text>
            {spot.address ? <View className="flex-row items-center gap-1.5">
              <MapPin size={14} color="rgba(255,255,255,0.75)" aria-hidden />
              <Text numberOfLines={1} style={[styles.soft, styles.flex]}>{spot.address}</Text>
            </View> : null}
            {spot.why ? <Text numberOfLines={3} style={[styles.soft, styles.why]}>{spot.why}</Text> : null}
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
        onPress={() => fling('pass')} style={styles.round}>
        <ThumbsDown size={25} color={NOPE} strokeWidth={2.25} aria-hidden />
      </PressableFeedback>
      <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel={`Heart ${spot.name}`}
        onPress={() => fling('heart')} style={[styles.round, styles.big, { backgroundColor: PURPLE }]}>
        <Heart size={30} color="#fff" fill="#fff" aria-hidden />
      </PressableFeedback>
      <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel={`Thumbs up on ${spot.name}`}
        onPress={() => fling('like')} style={styles.round}>
        <ThumbsUp size={25} color={YES} strokeWidth={2.25} aria-hidden />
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
    <Text style={styles.strong}>Connectly suggests {dateTime(times[0], TORONTO)}</Text>
    <Text style={styles.muted}>It’s the first hour your calendars both have free.</Text>
    <Button disabled={busy} onClick={() => onSubmit(times.map((_, index) => index))}>Confirm this time</Button>
    {times.length > 1 && <Button tone="ghost" disabled={busy} onClick={() => setRanking(true)}>Rank other times</Button>}
  </View>;
  return <View className="gap-2">
    <Text style={styles.strong}>Rank the times that suit you</Text>
    <Text style={styles.muted}>You’re both free at all of these. Tap them from most to least convenient.</Text>
    {times.map((at, index) => {
      const rank = order.indexOf(index);
      return <Pressable key={at} accessibilityRole="button" accessibilityState={{ selected: rank >= 0 }}
        accessibilityLabel={`${dateTime(at, TORONTO)}${rank >= 0 ? `, choice ${rank + 1}` : ''}`}
        onPress={() => setOrder(rank >= 0 ? order.filter(item => item !== index) : [...order, index])}
        style={({ pressed }) => [styles.time, rank >= 0 && styles.picked, pressed && styles.timePressed]}>
        <View style={[styles.rank, rank >= 0 && styles.ranked]}>
          {rank >= 0 && <Text style={styles.rankNumber}>{rank + 1}</Text>}
        </View>
        <Text style={[styles.body16, styles.flex]}>{dateTime(at, TORONTO)}</Text>
      </Pressable>;
    })}
    <Button disabled={busy || !order.length} onClick={() => onSubmit(order)}>Lock in my times</Button>
  </View>;
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 16, paddingBottom: 8 },
  lead: { paddingHorizontal: 16, paddingTop: 2, paddingBottom: 14 },
  connectly: { paddingHorizontal: 16, paddingBottom: 16 },
  muted: { fontSize: 15, lineHeight: 21, color: stan.muted },
  strong: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: stan.ink },
  body16: { fontSize: 16, lineHeight: 21, color: stan.ink },
  white: { color: '#fff' },
  flex: { flex: 1, minWidth: 0 },
  done: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: stan.success },
  section: { gap: 14, paddingHorizontal: 16, paddingVertical: 22 },
  sectionRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stan.line },
  sectionHead: { gap: 4 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  personText: { flex: 1, minWidth: 0, gap: 1 },
  personName: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: stan.ink },
  personNote: { fontSize: 14, lineHeight: 19, color: stan.muted },
  private: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -4 },
  privateText: { fontSize: 13, lineHeight: 17, color: stan.faint },
  pitchCaption: { position: 'absolute', left: 20, right: 20, bottom: 18, gap: 2 },
  pitchOverline: { ...type.overline, color: 'rgba(255,255,255,0.7)' },
  pitchName: { ...type.title, color: '#fff' },
  ideas: { gap: 10 },
  ideasTitle: { ...type.overline },
  idea: { flexDirection: 'row', gap: 12 },
  ideaNumber: { width: 18, fontSize: 18, lineHeight: 22, color: PURPLE },
  ideaText: { flex: 1, minWidth: 0, fontSize: 16, lineHeight: 22, color: stan.ink },
  answer: { flexDirection: 'row', gap: 10 },
  answerNo: { flex: 1 },
  answerYes: { flex: 1.6 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.tint },
  stepBody: { flex: 1, minWidth: 0, gap: 8, paddingTop: 8 },
  rule: { height: StyleSheet.hairlineWidth, marginLeft: 60, backgroundColor: stan.line },
  member: { paddingVertical: 10 },
  ask: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: PURPLE },
  asked: { backgroundColor: stan.tint },
  askText: { fontSize: 15, fontWeight: '600', color: '#fff' },
  askedText: { color: PURPLE },
  ticket: { overflow: 'hidden', borderRadius: 24, borderCurve: 'continuous', backgroundColor: stan.ink, marginBottom: 8 },
  ticketPhoto: { height: 170 },
  // How soon, in mint on the photo's corner: the one thing to know at a glance.
  ticketSoon: { position: 'absolute', top: 14, left: 16, zIndex: 1, height: 28, paddingHorizontal: 12, borderRadius: 14,
    justifyContent: 'center', backgroundColor: palette.mintLight },
  ticketSoonInline: { position: 'relative', top: 0, left: 0, alignSelf: 'flex-start', marginTop: 16, marginLeft: 20, marginBottom: -4 },
  ticketSoonText: { fontSize: 13, fontWeight: '700', color: palette.mintDark, fontVariant: ['tabular-nums'] },
  ticketBand: { height: 10 },
  ticketBody: { gap: 8, padding: 20, paddingTop: 14 },
  ticketOverline: { ...type.overline, color: '#aeb2ff' },
  ticketRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  ticketText: { flex: 1, minWidth: 0, fontSize: 15, lineHeight: 20, color: 'rgba(255,255,255,0.88)' },
  ticketWhy: { fontSize: 14, lineHeight: 19, color: 'rgba(255,255,255,0.6)' },
  ticketMaps: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, marginTop: 6, minHeight: 36, paddingHorizontal: 16,
    borderRadius: 18, backgroundColor: '#fff' },
  ticketMapsText: { fontSize: 15, fontWeight: '600', color: stan.ink },
  card: {
    height: 420, overflow: 'hidden', justifyContent: 'flex-end', borderRadius: 28, borderCurve: 'continuous', backgroundColor: '#0c0a18',
    shadowColor: '#1d1a2b', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  under: { position: 'absolute', left: 12, right: 12, top: 10, bottom: -10, opacity: 0.35 },
  chip: { position: 'absolute', top: 16, left: 16, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(12,10,24,0.55)' },
  chipText: { fontSize: 13, fontWeight: '600', color: '#fff' },
  body: { gap: 6, padding: 22 },
  light: { color: '#fff' },
  soft: { fontSize: 14, lineHeight: 19, color: 'rgba(255,255,255,0.78)' },
  why: { fontSize: 15, lineHeight: 21 },
  stamp: { position: 'absolute', top: 64, width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  pop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  // White buttons with coloured marks; only the heart is filled, since it's the one that decides. PressableFeedback clips its contents, which would cut this shadow off.
  round: {
    width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', overflow: 'visible', backgroundColor: '#fff',
    boxShadow: '0 2px 10px rgba(17, 13, 36, 0.12)',
  },
  big: { width: 72, height: 72, borderRadius: 36, boxShadow: '0 6px 18px rgba(79, 86, 246, 0.35)' },
  suggest: { minHeight: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 18, paddingRight: 6 },
  // Without Liquid Glass, a frosted white stands in.
  frosted: { backgroundColor: 'rgba(255, 255, 255, 0.82)', borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(25, 22, 53, 0.12)', boxShadow: '0 6px 24px rgba(25, 22, 53, 0.12)' },
  suggestInput: { flex: 1, minHeight: 44, color: stan.ink, fontSize: 16, fontWeight: '500', borderWidth: 0, outlineWidth: 0 },
  send: { width: 40, height: 40 },
  sendOn: { borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: PURPLE },
  match: { overflow: 'hidden', borderRadius: 20, borderCurve: 'continuous', backgroundColor: stan.tint },
  matchBody: { gap: 4, padding: 16 },
  matchLead: { fontSize: 14, lineHeight: 19, fontWeight: '600', color: PURPLE },
  photo: { height: 160, backgroundColor: stan.tintLine },
  time: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, borderRadius: 14, borderCurve: 'continuous',
    backgroundColor: stan.soft },
  picked: { backgroundColor: stan.tint },
  timePressed: { opacity: 0.7 },
  rank: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: stan.fieldLine, alignItems: 'center', justifyContent: 'center' },
  ranked: { borderColor: stan.accent, backgroundColor: stan.accent },
  rankNumber: { fontSize: 14, fontWeight: '700', color: '#fff', fontVariant: ['tabular-nums'] },
});
