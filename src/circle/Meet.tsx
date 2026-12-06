import { brand, font, gloss, glossLocations, palette, radius, shadow, stan, type } from '../ui/theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { LinearGradient } from 'expo-linear-gradient';
import { openAuthSessionAsync } from 'expo-web-browser';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Linking, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { montageStyles, tieLabel, tieScore, type Meet, type MeetPitch, type MeetPlace, type MeetPlan } from '../../web/lib/contracts/meet';
import type { CircleDirectory, Me } from '../../web/lib/contracts/member';
import { Field, Form, Input } from '../ui/Form';
import { Bone, Button, Empty, Feedback, Pending, ReadError } from '../ui/Kit';
import { ArrowUp, CalendarDays, Check, Handshake, Heart, Lock, MapPin, Play, Sparkle, ThumbsDown, ThumbsUp } from '../ui/glyphs';
import { easeOut, landIn, settleIn } from '../ui/nativeMotion';
import { StanArt } from '../ui/StanArt';
import { BubbleBadge, Chip, Coin, CountUp, PersonAvatar, Press, SectionHeader, StanButton, StanCard } from '../ui/StanKit';
import { ConnectlySays } from './Connectly';
import { videoFrame } from './InstagramVideo';
import { firstName } from './Leaderboard';
import { memberProfile, useProfile } from './Profile';
import { Segments, TabPage, usePullRefresh } from './TabPage';
import { demoEnabled } from '../demoFlow';
import { dateTime, errorMessage, requestUuid, stringValue, TORONTO, useAction, useRead, useRuntime } from './runtime';

const InlineVideo = lazy(() => import('./InstagramInlinePlayer'));
const pushes = Platform.OS !== 'web';
const useLastResponse = pushes ? Notifications.useLastNotificationResponse : () => undefined;

// While the app is open, a push shows as the app's own banner (src/notifications), so the system's stays away.
if (pushes) Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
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
    if (!enabled || !id || opened.current === id || typeof path !== 'string'
      || !(path === '/meet' || path === '/feed/stanley' || /^\/meet\/chat\/[0-9a-f-]{36}$/.test(path))) return;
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

type Who = { userId: string; name: string; handle: string | null };

/** Connects Google Calendar: opens Google, then claims the connection with the secret only this app holds. */
export function useConnectCalendar(action: ReturnType<typeof useAction>) {
  const { request, refresh } = useRuntime();
  return () => action.run(async () => {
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
}

/** A Montage Pitch before it plays: Stan's purple gloss with the person's face and name, and a white play button. */
function PitchVideo({ url, name, handle }: { url: string; name: string; handle?: string | null }) {
  const [playing, setPlaying] = useState(false);
  if (playing) return <Suspense fallback={<View style={videoFrame.frame}><ActivityIndicator color={stan.onBrand} /></View>}>
    <InlineVideo url={url} />
  </Suspense>;
  return <Press label={`Play ${name}’s Montage Pitch`} onPress={() => setPlaying(true)} sink={0.98} style={[videoFrame.frame, styles.pitchFrame]}>
    <LinearGradient colors={gloss} locations={glossLocations} style={StyleSheet.absoluteFill} />
    <View style={styles.pitchFace}><PersonAvatar name={name} handle={handle} size={92} ring={stan.onBrand} ringWidth={3} /></View>
    <View style={styles.playButton}><Play size={26} color={stan.accent} weight="fill" aria-hidden style={styles.playGlyph} /></View>
    <View style={styles.pitchCaption} pointerEvents="none">
      <Chip label="Montage Pitch" icon={Sparkle} tone="white" small />
      <Text style={styles.pitchName} numberOfLines={2}>{name}</Text>
    </View>
  </Press>;
}

/** Someone in Meet: their face and name, which open their profile card, and what ties you, with an action at the end. */
function Person({ who, note, children }: { who: Who; note?: string | null; children?: ReactNode }) {
  const openProfile = useProfile();
  return <View style={styles.person}>
    <Press label={`${who.name}’s profile`} hint="Opens their profile" sink={0.96} style={styles.personWho}
      onPress={event => openProfile(memberProfile(who, null, note ? { tie: note } : undefined), event.nativeEvent)}>
      <PersonAvatar name={who.name} handle={who.handle} size={48} />
      <View style={styles.personText}>
        <Text style={type.name} numberOfLines={1}>{who.name}</Text>
        {(who.handle || note) && <Text style={styles.personNote} numberOfLines={2}>
          {[who.handle && `@${who.handle}`, note].filter(Boolean).join(' · ')}
        </Text>}
      </View>
    </Press>
    {children}
  </View>;
}

/** How someone could fit in your videos: Connectly's ideas, each on a cream tile with Stan's yellow coin. */
function Ideas({ name, pitch }: { name: string; pitch: MeetPitch }) {
  if (!pitch.ideas) return <Text style={styles.muted}>Connectly is writing collab ideas…</Text>;
  return <View style={styles.ideas}>
    <Text style={type.eyebrow}>How {firstName(name)} could fit in your videos</Text>
    {pitch.ideas.map((idea, index) => <View key={idea.title} style={styles.idea}>
      <Coin size={28}>{index + 1}</Coin>
      <Text style={styles.ideaText}><Text style={styles.ideaTitle}>{idea.title}. </Text>{idea.detail}</Text>
    </View>)}
  </View>;
}

/**
 * Someone Connectly thinks you'd click with, or who wants to meet you, as one Stan card: their Montage Pitch on Stan's
 * gloss, who they are, the collab ideas, and the mint yes beside a quiet not now.
 */
function PitchCard({ who, eyebrow, headline, note, pitch, busy, onYes, onNo }: {
  who: Who; eyebrow: string; headline: string; note?: string | null; pitch: MeetPitch; busy: boolean;
  onYes: () => void; onNo: () => void;
}) {
  return <Animated.View entering={landIn}>
    <StanCard style={styles.pitchCard}>
      <View style={styles.pitchHead}>
        <Text style={type.eyebrow}>{eyebrow}</Text>
        <Text style={type.title}>{headline}</Text>
      </View>
      <Person who={who} note={note} />
      {pitch.video === 'ready' && pitch.videoUrl ? <PitchVideo url={pitch.videoUrl} name={who.name} handle={who.handle} />
        : pitch.video === 'pending' && <View style={styles.cutting}>
          <ActivityIndicator color={stan.accent} />
          <Text style={styles.cuttingText}>Connectly is cutting {firstName(who.name)}’s Montage Pitch…</Text>
        </View>}
      <Ideas name={who.name} pitch={pitch} />
      <View style={styles.answer}>
        <StanButton label="Not now" tone="soft" inline disabled={busy} onPress={onNo} />
        <View style={styles.flex}><StanButton label="Want to meet" tone="cta" wide disabled={busy} onPress={onYes} /></View>
      </View>
    </StanCard>
  </Animated.View>;
}

/** Meet while it loads: Connectly's bubble on the purple, the look picker, then the creators in your circle. */
function MeetPending() {
  return <TabPage title="Meet" hero={<Pending style={styles.hero}>
    <View style={styles.pendingSays}>
      <Bone size={40} onBrand />
      <Bone height={104} radius={20} onBrand style={styles.pendingBubble} />
    </View>
  </Pending>}>
    <View style={styles.page}>
      <Pending style={styles.section}>
        <View style={styles.pendingHeading}><Bone width={132} height={11} line={18} /><Bone width={150} height={16} line={25} /></View>
        <View><Bone width="92%" height={12} line={21} /><Bone width="56%" height={12} line={21} /></View>
        <Bone height={40} radius={20} />
      </Pending>
      <PeoplePending />
    </View>
  </TabPage>;
}

const pendingPeople = [[52, 70], [40, 0], [60, 44]] as const;

/** The creators in your circle while they load: the section's heading over a card of faces, names and the ask. */
function PeoplePending() {
  return <Pending style={styles.section}>
    <View style={styles.pendingHeading}><Bone width={156} height={11} line={18} /><Bone width={210} height={16} line={25} /></View>
    <StanCard style={styles.people}>
      {pendingPeople.map(([name, note], index) => <View key={name} style={index > 0 && styles.peopleRule}>
        <View style={styles.person}>
          <View style={styles.personWho}>
            <Bone size={48} />
            <View style={styles.personText}>
              <Bone width={`${name}%`} height={12} line={21} />
              {note > 0 && <Bone width={`${note}%`} height={11} line={19} />}
            </View>
          </View>
          <Bone width={112} height={36} radius={18} />
        </View>
      </View>)}
    </StanCard>
  </Pending>;
}

/** A part of the page: Stan's heavy heading with a short line over it, and room to breathe. */
function Section({ title, eyebrow, children }: { title: string; eyebrow?: string; children: ReactNode }) {
  return <View style={styles.section}>
    <SectionHeader title={title} eyebrow={eyebrow} />
    {children}
  </View>;
}

/** The top of Meet, on Stan's purple: Connectly saying what's new, and the week in three numbers. */
function MeetHero({ message, counts, under }: { message: string; counts: { value: number; label: string }[]; under: boolean }) {
  // With a ticket laid over the purple's edge, the band leaves room for it.
  return <View style={[styles.hero, under && styles.heroUnder]}>
    <ConnectlySays message={message} onBrand />
    {counts.some(count => count.value > 0) && <View style={styles.counts}>
      {counts.map((count, index) => <View key={count.label} style={[styles.count, { transform: [{ rotate: `${[-4, 3, -2][index]}deg` }] }]}
        accessible accessibilityLabel={`${count.value} ${count.label}`}>
        <View style={styles.countBubble}>
          <CountUp value={count.value} delay={220 + index * 120} style={styles.countValue} />
        </View>
        <Text style={styles.countLabel} numberOfLines={2}>{count.label}</Text>
      </View>)}
    </View>}
  </View>;
}

export function MeetPage({ me, active }: { me: Me; active: boolean }) {
  const read = useRead<Meet>(active ? '/meet' : null);
  const circle = useRead<CircleDirectory>(active ? '/circle' : null);
  const action = useAction();
  const { navigate } = useRuntime();
  const data = read.data;
  const pull = usePullRefresh(data ?? read.error, () => { read.refresh(); circle.refresh(); });
  const working = data?.received.some(item => item.pitch.video === 'pending' || !item.pitch.ideas)
    || data?.suggested?.some(item => item.pitch.video === 'pending')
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
        // Two moments get the reveal, once each on this phone: you both want to meet, and the spot you both picked.
        // The scripted demo keeps to its own steps.
        const key = match.plan?.place ? revealKey(match.userId, match.plan.place.name) : demoEnabled ? null : matchKey(match.userId);
        if (!key) continue;
        const seen = await AsyncStorage.getItem(key);
        if (!focused) return;
        if (seen) continue;
        navigate(`/meet/reveal/${match.userId}`);
        await AsyncStorage.setItem(key, '1');
        // A spot means the match itself is old news.
        if (match.plan?.place) await AsyncStorage.setItem(matchKey(match.userId), '1');
        return;
      }
    }
    void revealNewPlace(data.matches).catch(() => {});
    return () => { focused = false; };
  }, [active, data?.matches, navigate]);

  const want = (userId: string, value: boolean, message?: string) =>
    action.mutate<Meet>(`/meet/${userId}`, 'PUT', { want: value }, message);
  const connectCalendar = useConnectCalendar(action);

  if (read.error) return <TabPage title="Meet"><View style={styles.pad}><ReadError error={read.error} retry={read.refresh} /></View></TabPage>;
  if (!data) return <MeetPending />;
  const suggested = data.suggested ?? [];
  const busy = new Set([...data.matches, ...data.received, ...suggested].map(item => item.userId));
  const ties = new Map(data.ties.map(tie => [tie.userId, tie]));
  // People you're tied to through contacts or shared inspiration come first.
  const people = (circle.data?.members ?? []).filter(member => member.userId !== me.userId && !busy.has(member.userId))
    .sort((a, b) => tieScore(ties.get(b.userId)) - tieScore(ties.get(a.userId)));
  // A calendar is all planning needs, and only where this API can connect one.
  const ready = data.calendar || !data.calendarAvailable;
  const planning = data.matches.find(match => match.plan?.status !== 'planned');
  const planned = data.matches.filter(match => match.plan?.status === 'planned' && match.plan.startAt);
  const open = data.matches.filter(match => !planned.includes(match));
  const message = suggested[0] ? `${firstName(suggested[0].name)} just joined @${suggested[0].group}’s Inspo Group. I cut a montage so you can see their work.`
    : data.received.length > 1 ? `${data.received.length} creators want to meet you. Watch their intros below.`
    : data.received[0] ? `${firstName(data.received[0].name)} wants to meet you! I cut their intro for you.`
    : planning ? `You and ${firstName(planning.name)} both want to meet! Let’s find a time and a spot.`
    : people.length ? 'I’m watching your Inspo Groups for creators you’d click with. Tap Want to meet and I’ll send them your intro.'
    : 'I’m keeping watch for creators you’d click with. I’ll ping you when I spot one.';

  return <TabPage title="Meet" refreshControl={pull} hero={<MeetHero message={message} under={planned.length > 0} counts={[
    { value: data.received.length + suggested.length, label: 'want to meet' },
    { value: open.length, label: 'planning' },
    { value: planned.length, label: 'coming up' },
  ]} />}>
    {/* The next meetup is a ticket laid over the purple's edge, a little askew, as Stan lays cards over its hero. */}
    {planned.length > 0 && <View style={styles.tickets}>
      {planned.map((match, index) => <Meetup key={match.userId} match={match} tilt={index === 0 ? -1.5 : 1} />)}
    </View>}
    <View style={styles.page}>
      {(action.busy || !!action.error || !!action.success) && <Feedback {...action} />}

      {data.received.map(item => <PitchCard key={item.userId} who={item} eyebrow="A pitch for you"
        headline={`${firstName(item.name)} wants to meet you`} note={tieLabel(ties.get(item.userId)) || null} pitch={item.pitch} busy={action.busy}
        onNo={() => void want(item.userId, false)}
        onYes={() => void want(item.userId, true, `You and ${firstName(item.name)} both want to meet.`)} />)}

      {suggested.map(item => <PitchCard key={item.userId} who={item} eyebrow="Connectly’s pick"
        headline={`You’d click with ${firstName(item.name)}`} note={`New in @${item.group}, which you’re in too`} pitch={item.pitch}
        busy={action.busy} onNo={() => void want(item.userId, false)}
        onYes={() => void want(item.userId, true, `Connectly is sending ${firstName(item.name)} your Montage Pitch.`)} />)}

      {open.map(match => <Section key={match.userId} eyebrow="Planning together" title={`You and ${firstName(match.name)}`}>
        <Person who={match}>
          <Chip label="Private" icon={Lock} tone="tint" small />
        </Person>
        {!demoEnabled && <StanButton label={`Chat with ${firstName(match.name)}`} tone="brand" wide onPress={() => navigate(`/meet/chat/${match.userId}`)} />}
        <MatchPlan match={match} ready={Boolean(ready)} />
      </Section>)}

      {data.matches.length > 0 && !ready && <Section eyebrow="Two things first" title="Plan your meetups">
        <StanCard tone="cream" style={styles.steps}>
          <Text style={styles.muted}>Connectly finds hours you’re both free and spots between you. Then you both swipe and rank.</Text>
          <View style={styles.step}>
            <BubbleBadge size={52} tone="brand" tilt={-6}><StanArt name="calendar" size={30} /></BubbleBadge>
            <View style={styles.stepBody}>
              <Text style={type.name}>Google Calendar</Text>
              {!data.calendar && (data.calendarAvailable
                ? <StanButton label="Connect Google Calendar" tone="brand" size="sm" disabled={action.busy} onPress={() => void connectCalendar()} />
                : <Text style={styles.muted}>Calendar connections aren’t set up yet.</Text>)}
              {data.calendar && <View style={styles.done}><Check size={16} color={stan.success} aria-hidden />
                <Text style={styles.doneText}>Connected</Text></View>}
            </View>
          </View>
          <View style={styles.step}>
            <BubbleBadge size={52} tone="mint" tilt={5}><StanArt name="pin" size={30} /></BubbleBadge>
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
        </StanCard>
      </Section>}

      {/* Below everything waiting on an answer, so a new pitch is the first thing on the page. */}
      <Section eyebrow="Your Montage Pitch" title="Pick your look">
        <Text style={styles.muted}>Connectly cuts the intro video you send in this style, from your next pitch on.</Text>
        <Segments radio value={data.montageStyle} disabled={action.busy}
          options={montageStyles.map(style => ({ value: style, label: style[0].toUpperCase() + style.slice(1) }))}
          onChange={style => void action.mutate<Meet>('/meet/settings', 'PUT', { montageStyle: style })} />
      </Section>

      {people.length > 0 ? <Section eyebrow="Want to meet someone?" title="Creators on Stan Connect">
        <StanCard style={styles.people}>
          <View role="list">
            {people.map((member, index) => {
              const sent = data.sent.includes(member.userId);
              return <View key={member.userId} style={index > 0 && styles.peopleRule}>
                <Person who={{ userId: member.userId, name: member.displayName, handle: null }} note={tieLabel(ties.get(member.userId)) || null}>
                  <Press disabled={action.busy} selected={sent} label={sent ? `Requested ${member.displayName}` : `Want to meet ${member.displayName}`}
                    onPress={() => void want(member.userId, !sent, sent ? undefined : `Connectly is sending ${firstName(member.displayName)} your Montage Pitch.`)}
                    style={[styles.ask, sent && styles.asked]}>
                    {sent && <Check size={15} color={stan.accentInk} aria-hidden />}
                    <Text style={[styles.askText, sent && styles.askedText]}>{sent ? 'Requested' : 'Want to meet'}</Text>
                  </Press>
                </Person>
              </View>;
            })}
          </View>
        </StanCard>
      </Section> : data.matches.length + data.received.length + suggested.length === 0 && (circle.error
        ? <ReadError error={circle.error} retry={circle.refresh} />
        : circle.data ? <Empty icon={Handshake} title="No one to meet yet" description="Creators appear here when they join one of your Inspo Groups." />
        : <PeoplePending />)}
    </View>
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

/**
 * A meetup that's set, as a Stan ticket: the spot's photo with how soon in mint, who and when and where, a torn
 * perforation, and the way there as the mint action.
 */
function Meetup({ match, tilt = 0 }: { match: Meet['matches'][number]; tilt?: number }) {
  const plan = match.plan;
  const { navigate } = useRuntime();
  const [failed, setFailed] = useState(false);
  if (!plan?.startAt) return null;
  const place = plan.place;
  const soon = countdown(plan.startAt);
  const photo = place?.imageUrl && !failed;
  return <Animated.View entering={landIn} style={[styles.ticket, { transform: [{ rotate: `${tilt}deg` }] }]}>
    <View style={styles.ticketPhoto}>
      {photo ? <Image source={{ uri: place.imageUrl }} onError={() => setFailed(true)} accessibilityLabel={`Photo of ${place.name}`}
        style={StyleSheet.absoluteFill} /> : <LinearGradient colors={gloss} locations={glossLocations} style={StyleSheet.absoluteFill} />}
      {soon && <View style={styles.ticketSoon}><Text style={styles.ticketSoonText}>{soon}</Text></View>}
    </View>
    <View style={styles.ticketBody}>
      <Text style={type.eyebrow}>Up next</Text>
      <Text style={type.title}>You’re meeting {firstName(match.name)}</Text>
      <View style={styles.ticketRow}>
        <CalendarDays size={18} color={stan.accent} weight="fill" aria-hidden />
        <Text style={styles.ticketText}>{dateTime(plan.startAt, TORONTO)} · 1 hour</Text>
      </View>
      {place ? <View style={styles.ticketRow}>
        <MapPin size={18} color={stan.accent} weight="fill" aria-hidden />
        <Text style={styles.ticketText}>{[place.name, place.address].filter(Boolean).join(', ')}</Text>
      </View> : <Text style={styles.muted}>Choose a café together.</Text>}
      {place?.why ? <Text style={styles.ticketWhy}>{place.why}</Text> : null}
    </View>
    <View style={styles.perforation} aria-hidden>
      <View style={[styles.notch, styles.notchLeft]} />
      <View style={styles.perforationLine} />
      <View style={[styles.notch, styles.notchRight]} />
    </View>
    <View style={styles.ticketFoot}>
      <Person who={match}>
        {demoEnabled ? place && /^https?:\/\//i.test(place.mapsUrl) && <StanButton label="Maps" tone="cta" size="sm" inline
          accessibilityLabel={`Open ${place.name} in Maps`} onPress={() => void Linking.openURL(place.mapsUrl).catch(() => {})} />
          : <StanButton label="Chat" tone="cta" size="sm" inline accessibilityLabel={`Chat with ${firstName(match.name)}`}
            onPress={() => navigate(`/meet/chat/${match.userId}`)} />}
      </Person>
    </View>
  </Animated.View>;
}

function MatchPlan({ match, ready }: { match: Meet['matches'][number]; ready: boolean }) {
  const plan = match.plan;
  const name = firstName(match.name);
  if (plan?.status === 'planned' && plan.startAt) return <Meetup match={match} />;
  if (plan?.status === 'choosing') return <Choosing match={match} plan={plan} />;
  const line = plan?.status === 'scheduling' ? `You both want to meet! Connectly is finding times and spots between you…`
    : plan?.status === 'failed' ? 'Connectly couldn’t find a free hour this week. Update your starting point to try again.'
    : ready ? `You both want to meet. Waiting for ${name} to connect their calendar.`
    : 'You both want to meet. Connect your calendar so Connectly can find a time.';
  return <StanCard tone="tint" flat><Text style={styles.planLine}>{line}</Text></StanCard>;
}

export type Vote = 'heart' | 'like' | 'pass';
/** Where this phone remembers it has shown a reveal: the match itself, and each spot agreed. */
export const matchKey = (userId: string) => `meet-match:${userId}`;
export const revealKey = (userId: string, place: string) => `meet-reveal:${userId}:${place}`;

/**
 * Swiping a pair's deck. A swiped card leaves at once and its vote is sent after it, one request at a time, because
 * the server rewrites this person's whole list of votes.
 */
export function useSpotVotes(userId: string, plan: MeetPlan) {
  const { request, refresh } = useRuntime();
  const [gone, setGone] = useState<string[]>([]);
  const [error, setError] = useState('');
  const queue = useRef(Promise.resolve());
  const deck = plan.deck.filter(spot => !gone.includes(spot.name));
  const send = (task: () => Promise<unknown>, undo: () => void) => {
    setError('');
    queue.current = queue.current.then(task).then(() => {}, cause => { undo(); setError(errorMessage(cause)); }).finally(refresh);
  };
  const vote = (spot: string, choice: Vote) => {
    setGone(list => [...list, spot]);
    send(() => request<Meet>(`/meet/${userId}/place`, 'PUT', { name: spot, vote: choice }),
      () => setGone(list => list.filter(item => item !== spot)));
  };
  const suggest = (spot: string) => new Promise<boolean>(resolve => send(async () => {
    await request<Meet>(`/meet/${userId}/suggest`, 'POST', { name: spot });
    resolve(true);
  }, () => resolve(false)));
  return { deck, vote, suggest, error };
}

/** Swipe spots; the first one you both heart is where you're meeting. Then rank the times. */
function Choosing({ match, plan }: { match: Meet['matches'][number]; plan: MeetPlan }) {
  const times = useAction();
  const { deck, vote, suggest, error } = useSpotVotes(match.userId, plan);
  const top = deck[0];
  const name = firstName(match.name);

  return <View style={styles.choosing}>
    {plan.place ? <Animated.View entering={settleIn}>
      <StanCard tone="tint" flat style={styles.match}>
        {!!plan.place.imageUrl && <Image source={{ uri: plan.place.imageUrl }} accessibilityLabel={`Photo of ${plan.place.name}`} style={styles.photo} />}
        <View style={styles.matchBody}>
          <Text style={type.eyebrow}>It’s a match! You’re meeting at</Text>
          <Text style={type.section}>{plan.place.name}</Text>
          {plan.place.address ? <Text style={styles.muted}>{plan.place.address}</Text> : null}
          {/^https?:\/\//i.test(plan.place.mapsUrl) && <StanButton label="Open in Maps" tone="brand" size="sm"
            onPress={() => void Linking.openURL(plan.place!.mapsUrl).catch(() => {})} />}
        </View>
      </StanCard>
    </Animated.View> : <>
      {top ? <SpotCard key={top.name} spot={top} more={deck.length > 1} onVote={choice => vote(top.name, choice)}
        label={`Heart the spot you love. If ${name} hearts it too, that’s the place.`} />
        : <StanCard tone="tint" flat><Text style={styles.planLine}>{plan.deck.length > deck.length ? 'Checking for a match…'
          : plan.partner.swiped ? `Connectly couldn’t find spots this time. Suggest one to ${name} below.`
          : `Your picks are in! If ${name} hearts one you hearted, it’s the spot.`}</Text></StanCard>}
      <SuggestBar partner={name} onSuggest={suggest} />
    </>}
    {(plan.place || !top) && (plan.ranking
      ? <StanCard tone="tint" flat><Text style={styles.planLine}>{plan.partner.ranked ? 'You both picked your times.'
        : `Your time is in. Waiting for ${name} to confirm theirs.`}</Text></StanCard>
      : <TimeRanker times={plan.times} busy={times.busy}
        onSubmit={ranking => void times.mutate<Meet>(`/meet/${match.userId}/times`, 'PUT', { ranking })} />)}
    <Feedback error={error || times.error} />
  </View>;
}

const motion = ReduceMotion.System;
const fly = { duration: 220, easing: easeOut, reduceMotion: motion };
// Each spot gets its own Stan colour, the same on every phone. It shows while the spot's photo loads.
const tones = [[brand[400], brand[900]], [palette.flame, brand[950]], [palette.sky, brand[950]], [palette.orchid, brand[950]],
  [palette.mintDark, brand[950]]] as const;
const toneOf = (name: string) => tones[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % tones.length];

/** One spot to swipe. `tall` fills the height it is given, for the full-screen deck. */
export function SpotCard({ spot, label, more, onVote, tall = false }: {
  spot: MeetPlace; label: string; more: boolean; onVote: (vote: Vote) => void; tall?: boolean;
}) {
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

  return <View style={[styles.spot, tall && styles.flex]}>
    <Text style={[styles.muted, tall && styles.onBrand]}>{label}</Text>
    <View style={tall && styles.flex}>
      {/* The next spot waits underneath, turned a little, as Stan stacks its cards. */}
      {more && <View style={[styles.card, styles.under]} />}
      <GestureDetector gesture={gesture}>
        <Animated.View style={[styles.card, tall && styles.cardTall, card]} accessible accessibilityHint="Double-tap to heart" onAccessibilityTap={() => fling('heart')}
          accessibilityLabel={[spot.name, spot.address, spot.why].filter(Boolean).join('. ')}>
          <LinearGradient colors={[from, to]} style={StyleSheet.absoluteFill} />
          {!!spot.imageUrl && <>
            <Image source={{ uri: spot.imageUrl }} resizeMode="cover" style={StyleSheet.absoluteFill} />
            {/* Darkens the lower half so the name reads on any photo. */}
            <LinearGradient colors={['rgba(19, 31, 96, 0)', 'rgba(19, 31, 96, 0.88)']} locations={[0.35, 0.85]} style={StyleSheet.absoluteFill} />
          </>}
          <View style={styles.spotChip}>
            <Chip label={spot.suggestedBy ? `Suggested by ${spot.suggestedBy}` : 'Connectly’s pick'} emoji={spot.suggestedBy ? '📍' : '✨'} tone="white" small />
          </View>
          <View style={styles.body}>
            <Text numberOfLines={2} style={[type.title, styles.white]}>{spot.name}</Text>
            {spot.address ? <View style={styles.spotPlace}>
              <MapPin size={15} color={stan.onBrand} weight="fill" aria-hidden />
              <Text numberOfLines={1} style={[styles.soft, styles.flex]}>{spot.address}</Text>
            </View> : null}
            {spot.why ? <Text numberOfLines={3} style={[styles.soft, styles.why]}>{spot.why}</Text> : null}
          </View>
          <Animated.View style={[styles.stamp, styles.stampYes, yes]} pointerEvents="none">
            <ThumbsUp size={24} color={stan.ctaInk} weight="fill" aria-hidden />
          </Animated.View>
          <Animated.View style={[styles.stamp, styles.stampNo, nope]} pointerEvents="none">
            <ThumbsDown size={24} color={stan.onBrand} weight="fill" aria-hidden />
          </Animated.View>
          <Animated.View style={[styles.pop, heart]} pointerEvents="none">
            <Heart size={110} color={stan.onBrand} weight="fill" aria-hidden />
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
    <View style={styles.votes}>
      <Press label={`Thumbs down on ${spot.name}`} onPress={() => fling('pass')} sink={0.9} style={styles.round}>
        <ThumbsDown size={26} color={palette.coral} weight="fill" aria-hidden />
      </Press>
      {/* On the purple of the full-screen deck the heart is Stan's mint, so the one button that decides still stands out. */}
      <Press label={`Heart ${spot.name}`} onPress={() => fling('heart')} sink={0.9} style={[styles.round, styles.big, tall && styles.bigOnBrand]}>
        {!tall && <LinearGradient colors={gloss} locations={glossLocations} style={[StyleSheet.absoluteFill, styles.bigFill]} />}
        <Heart size={32} color={tall ? stan.ctaInk : stan.onBrand} weight="fill" aria-hidden />
      </Press>
      <Press label={`Thumbs up on ${spot.name}`} onPress={() => fling('like')} sink={0.9} style={styles.round}>
        <ThumbsUp size={26} color={palette.mintDark} weight="fill" aria-hidden />
      </Press>
    </View>
  </View>;
}

/** A field for a spot of your own: it lands on top of the other person's cards, already hearted by you. */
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
  return <View style={styles.suggest}>
    <MapPin size={20} color={stan.accent} weight="fill" aria-hidden />
    <TextInput value={text} onChangeText={setText} onSubmitEditing={() => void submit()} editable={!busy} maxLength={80}
      placeholder="Suggest a place…" placeholderTextColor={stan.faint} accessibilityLabel="Suggest a place"
      accessibilityHint={`Adds it to ${partner}’s cards, hearted by you`}
      returnKeyType="send" submitBehavior="blurAndSubmit" style={styles.suggestInput} />
    {busy ? <ActivityIndicator color={stan.accent} style={styles.send} />
      : ready && <Press label="Suggest" onPress={() => void submit()} sink={0.9} style={[styles.send, styles.sendOn]}>
        <ArrowUp size={18} color={stan.ctaInk} aria-hidden />
      </Press>}
  </View>;
}

function TimeRanker({ times, busy, onSubmit }: { times: string[]; busy: boolean; onSubmit: (ranking: number[]) => void }) {
  const [order, setOrder] = useState<number[]>([]);
  const [ranking, setRanking] = useState(false);
  // Confirming takes the times in the order they came, earliest first, so two people who both confirm meet at the first one.
  if (!ranking) return <StanCard tone="cream" style={styles.timeCard}>
    <Text style={type.eyebrow}>Connectly suggests</Text>
    <Text style={type.section}>{dateTime(times[0], TORONTO)}</Text>
    <Text style={styles.muted}>It’s the first hour your calendars both have free.</Text>
    <StanButton label="Confirm this time" tone="cta" wide disabled={busy} onPress={() => onSubmit(times.map((_, index) => index))} />
    {times.length > 1 && <View style={styles.center}><StanButton label="Rank other times" tone="ghost" arrow={false} disabled={busy}
      onPress={() => setRanking(true)} /></View>}
  </StanCard>;
  return <StanCard tone="cream" style={styles.timeCard}>
    <Text style={type.eyebrow}>Rank the times that suit you</Text>
    <Text style={styles.muted}>You’re both free at all of these. Tap them from most to least convenient.</Text>
    {times.map((at, index) => {
      const rank = order.indexOf(index);
      return <Press key={at} selected={rank >= 0} sink={0.98}
        label={`${dateTime(at, TORONTO)}${rank >= 0 ? `, choice ${rank + 1}` : ''}`}
        onPress={() => setOrder(rank >= 0 ? order.filter(item => item !== index) : [...order, index])}
        style={[styles.time, rank >= 0 && styles.picked]}>
        {rank >= 0 ? <Coin size={28} fill={stan.accent} ink={stan.onBrand}>{rank + 1}</Coin> : <View style={styles.rank} />}
        <Text style={[styles.timeText, rank >= 0 && styles.timeTextOn]}>{dateTime(at, TORONTO)}</Text>
      </Press>;
    })}
    <StanButton label="Lock in my times" tone="cta" wide disabled={busy || !order.length} onPress={() => onSubmit(order)} />
  </StanCard>;
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  page: { paddingHorizontal: 16, paddingTop: 8, gap: 32 },
  hero: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 18, gap: 18 },
  heroUnder: { paddingBottom: 66 },
  counts: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 8 },
  count: { alignItems: 'center', gap: 6, width: 92 },
  countBubble: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: brand[400],
    borderWidth: 3, borderColor: brand[300], boxShadow: shadow.onBrand },
  countValue: { fontFamily: font.heavy, fontSize: 26, lineHeight: 30, color: stan.onBrand, fontVariant: ['tabular-nums'] },
  countLabel: { fontFamily: font.heavy, fontSize: 11, lineHeight: 14, letterSpacing: 0.6, textTransform: 'uppercase', textAlign: 'center',
    color: stan.onBrand },
  tickets: { paddingHorizontal: 16, marginTop: -54, marginBottom: 8, gap: 18 },
  muted: { fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: stan.muted },
  white: { color: stan.onBrand },
  onBrand: { color: stan.onBrandSoft, textAlign: 'center' },
  cardTall: { height: undefined, flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  center: { alignItems: 'center' },
  section: { gap: 14 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  personWho: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  personText: { flex: 1, minWidth: 0, gap: 1 },
  personNote: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: stan.muted },
  pitchCard: { gap: 18, padding: 18 },
  pitchHead: { gap: 2 },
  pitchFrame: { borderRadius: radius.card },
  pitchFace: { marginBottom: 40 },
  playButton: { position: 'absolute', width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center',
    backgroundColor: stan.surface, boxShadow: shadow.onBrand, top: '50%', marginTop: 8 },
  playGlyph: { marginLeft: 3 },
  pitchCaption: { position: 'absolute', left: 18, right: 18, bottom: 18, gap: 8 },
  pitchName: { ...type.title, color: stan.onBrand },
  cutting: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radius.tile, backgroundColor: stan.tint },
  cuttingText: { flex: 1, fontFamily: font.semibold, fontSize: 14, color: stan.accentInk },
  ideas: { gap: 10 },
  idea: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: radius.tile, borderCurve: 'continuous',
    backgroundColor: stan.cream },
  ideaTitle: { fontFamily: font.bold },
  ideaText: { flex: 1, minWidth: 0, fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: stan.ink },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  steps: { gap: 18 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  stepBody: { flex: 1, minWidth: 0, gap: 8, paddingTop: 4 },
  done: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  doneText: { fontFamily: font.bold, fontSize: 15, color: stan.success },
  people: { paddingVertical: 6 },
  peopleRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stan.line },
  ask: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, paddingHorizontal: 14, borderRadius: radius.pill,
    backgroundColor: stan.accent, boxShadow: shadow.brand },
  asked: { backgroundColor: stan.tint, boxShadow: undefined },
  askText: { fontFamily: font.bold, fontSize: 14, color: stan.onBrand },
  askedText: { color: stan.accentInk },
  ticket: { overflow: 'hidden', borderRadius: radius.large, borderCurve: 'continuous', backgroundColor: stan.surface, boxShadow: shadow.onBrand },
  ticketPhoto: { height: 150, backgroundColor: stan.night },
  // How soon, in mint on the photo's corner: the one thing to know at a glance.
  ticketSoon: { position: 'absolute', top: 14, left: 16, height: 30, paddingHorizontal: 13, borderRadius: radius.pill,
    justifyContent: 'center', backgroundColor: stan.cta },
  ticketSoonText: { fontFamily: font.heavy, fontSize: 13, color: stan.ctaInk, fontVariant: ['tabular-nums'] },
  ticketBody: { gap: 8, padding: 20, paddingTop: 16, paddingBottom: 14 },
  ticketRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  ticketText: { flex: 1, minWidth: 0, fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: stan.ink },
  ticketWhy: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: stan.muted },
  perforation: { height: 24, justifyContent: 'center' },
  perforationLine: { marginHorizontal: 20, borderTopWidth: 2, borderStyle: 'dashed', borderColor: stan.line },
  notch: { position: 'absolute', top: 0, width: 24, height: 24, borderRadius: 12, backgroundColor: stan.page },
  notchLeft: { left: -12 },
  notchRight: { right: -12 },
  ticketFoot: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 18 },
  planLine: { fontFamily: font.semibold, fontSize: 15, lineHeight: 21, color: stan.accentInk },
  choosing: { gap: 16 },
  spot: { gap: 14 },
  card: { height: 420, overflow: 'hidden', justifyContent: 'flex-end', borderRadius: radius.large, borderCurve: 'continuous',
    backgroundColor: stan.night, boxShadow: shadow.card },
  under: { position: 'absolute', left: 10, right: 10, top: 6, bottom: -6, backgroundColor: brand[200], transform: [{ rotate: '3deg' }] },
  spotChip: { position: 'absolute', top: 16, left: 16 },
  spotPlace: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  body: { gap: 6, padding: 22 },
  soft: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: 'rgba(255, 255, 255, 0.82)' },
  why: { fontSize: 15, lineHeight: 21 },
  stamp: { position: 'absolute', top: 64, width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: stan.onBrand },
  stampYes: { left: 16, backgroundColor: stan.cta, transform: [{ rotate: '-12deg' }] },
  stampNo: { right: 16, backgroundColor: palette.coral, transform: [{ rotate: '12deg' }] },
  pop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  votes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24 },
  // White buttons with coloured marks; only the heart is filled, since it's the one that decides.
  round: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.surface,
    boxShadow: shadow.card },
  big: { width: 76, height: 76, borderRadius: 38, boxShadow: shadow.brand },
  bigFill: { borderRadius: 38 },
  bigOnBrand: { backgroundColor: stan.cta, boxShadow: shadow.onBrand },
  suggest: { minHeight: 54, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 18, paddingRight: 7,
    backgroundColor: stan.surface, borderWidth: 1.5, borderColor: stan.fieldLine },
  suggestInput: { flex: 1, minHeight: 44, color: stan.ink, fontSize: 16, fontFamily: font.medium, borderWidth: 0, outlineWidth: 0 },
  send: { width: 40, height: 40 },
  sendOn: { borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.cta },
  match: { overflow: 'hidden', padding: 0 },
  matchBody: { gap: 6, padding: 16 },
  photo: { height: 160, backgroundColor: stan.tintLine },
  timeCard: { gap: 10, padding: 18 },
  time: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, borderRadius: radius.pill,
    backgroundColor: stan.surface, borderWidth: 1.5, borderColor: stan.line },
  picked: { borderColor: stan.accent, backgroundColor: stan.tint },
  rank: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: stan.fieldLine },
  timeText: { flex: 1, fontFamily: font.semibold, fontSize: 15, color: stan.ink },
  timeTextOn: { color: stan.accentInk },
  // Connectly's face and bubble, laid out as `ConnectlySays` lays them.
  pendingSays: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  pendingBubble: { flex: 1, borderBottomLeftRadius: 6 },
  pendingHeading: { gap: 2 },
});
