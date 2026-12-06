import AsyncStorage from '@react-native-async-storage/async-storage';
import { Stack } from 'expo-router';
import { openAuthSessionAsync } from 'expo-web-browser';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Image, Linking, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Meet, MeetChat, MeetPlace, MeetPlan, MeetSelfie } from '../../web/lib/contracts/meet';
import type { Me } from '../../web/lib/contracts/member';
import { apiUrl } from '../endpoints';
import { photoAddress } from '../ui/avatar';
import { CalendarDays, Camera, ChevronRight, MapPin, Trophy, X } from '../ui/glyphs';
import { Feedback, NotFound, ReadError } from '../ui/Kit';
import { riseIn } from '../ui/nativeMotion';
import { Press, RoundButton, StanButton } from '../ui/StanKit';
import { brand, font, radius, shadow, stan, type } from '../ui/theme';
import { firstName } from './Leaderboard';
import { revealKey, SpotCard, useConnectCalendar, useSpotVotes } from './Meet';
import { Bubble, ChatBar, Composer, showGroupBoard, Thread, ThreadPending } from './MemberTabs';
import { memberProfile, useProfile } from './Profile';
import { dateTime, requestUuid, TORONTO, useAction, useRead, useRuntime } from './runtime';
import { StanleyFace, StanleyThinking } from './Stanley';

type Match = Meet['matches'][number];

/**
 * The private chat of two people who both want to meet. Stanley speaks in it too: when both calendars are free, and the
 * spot and time once both heart the same place. Above the composer sits whatever the pair has to do next, which is
 * choosing a location, then posting the photo of their meetup.
 */
export function MeetChatPage({ me, userId, active, onBack }: { me: Me; userId: string; active: boolean; onBack: () => void }) {
  const { request, navigate } = useRuntime();
  const meet = useRead<Meet>('/meet');
  const chat = useRead<MeetChat>(`/meet/${userId}/messages`);
  const action = useAction();
  const openProfile = useProfile();
  const [draft, setDraft] = useState('');
  const [swiping, setSwiping] = useState(false);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const match = meet.data?.matches.find(item => item.userId === userId);
  const place = match?.plan?.place ?? null;
  const refreshChat = chat.refresh;
  const refreshMeet = meet.refresh;

  // ponytail: polls every few seconds while the chat is open. Subscribe to the table if chats get busy.
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => { refreshChat(); refreshMeet(); }, 4000);
    return () => clearInterval(timer);
  }, [active, refreshChat, refreshMeet]);

  // The spot both of you picked gets its moment once on this phone. The deck closes first: a screen pushed while a
  // full-screen sheet is still up opens underneath it.
  useEffect(() => {
    if (!active || !place) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    void (async () => {
      const key = revealKey(userId, place.name);
      if (await AsyncStorage.getItem(key) || !live) return;
      await AsyncStorage.setItem(key, '1');
      setSwiping(false);
      timer = setTimeout(() => navigate(`/meet/reveal/${userId}`), 450);
    })().catch(() => {});
    return () => { live = false; clearTimeout(timer); };
  }, [active, navigate, place, userId]);

  const send = () => void action.run(async () => {
    const text = draft.trim();
    if (!text) return;
    await request<MeetChat>(`/meet/${userId}/messages`, 'POST', { text }, requestUuid());
    setDraft(current => current.trim() === text ? '' : current);
    refreshChat();
  });
  // The photo is taken on a page the API serves, in the phone's own browser, which already has the camera.
  const takePhoto = () => void action.run(async () => {
    const { path } = await request<MeetSelfie>(`/meet/${userId}/selfie`, 'POST', {}, requestUuid());
    if (!apiUrl) throw new Error('The meetup photo page couldn’t be opened.');
    if (Platform.OS === 'web') await Linking.openURL(`${apiUrl}${path}`);
    else await openAuthSessionAsync(`${apiUrl}${path}`, 'stanconnect://meet', { preferEphemeralSession: true });
    refreshChat();
    refreshMeet();
  });

  if (meet.error || chat.error) return <View style={styles.page}>
    <ChatBar name="Meet" onBack={onBack} />
    <View style={styles.pad}>{meet.data && !match ? <NotFound /> : <ReadError error={meet.error ?? chat.error} retry={() => { refreshMeet(); refreshChat(); }} />}</View>
  </View>;
  // Whoever it is names the bar as soon as Meet has loaded, while the messages are still coming.
  if (!meet.data || !chat.data) return <View style={styles.page}>
    <ChatBar name={match?.name ?? 'Meet'} handle={match?.handle} onBack={onBack} />
    <View style={styles.pending}><ThreadPending intro /></View>
  </View>;
  if (!match) return <View style={styles.page}><ChatBar name="Meet" onBack={onBack} /><View style={styles.pad}><NotFound /></View></View>;

  const name = firstName(match.name);
  const { messages, group } = chat.data;
  const posted = messages.some(message => message.photo);

  return <View style={styles.page}>
    <Stack.Screen options={{ title: match.name, headerShown: false, statusBarStyle: 'light' }} />
    <ChatBar name={match.name} handle={match.handle} onBack={onBack}
      onProfile={event => openProfile(memberProfile(match, null, { tie: 'You both want to meet' }), event.nativeEvent)} />
    <Thread label={`Messages with ${match.name}`} list={list} composer={<>
      {action.error ? <View style={styles.error}><Feedback error={action.error} /></View> : null}
      <Next match={match} data={meet.data} group={group} posted={posted} busy={action.busy} onSwipe={() => setSwiping(true)}
        onPhoto={takePhoto} onBoard={() => { if (group) showGroupBoard(group); navigate('/inspo'); }} />
      <Composer value={draft} onChange={setDraft} placeholder={`Message ${name}`} busy={action.busy} onSend={send} />
    </>}>
      <View style={styles.intro}>
        <Text style={type.section}>You and {name}</Text>
        <Text style={styles.hint}>Only the two of you and Stanley are here.</Text>
      </View>
      {/* A new message rises in. The history that is there on arrival just appears. */}
      <LayoutAnimationConfig skipEntering>
        {messages.map((message, index) => {
          const own = message.authorId === me.userId;
          const stanley = message.authorId === null;
          const last = messages[index + 1]?.authorId !== message.authorId;
          const photo = photoAddress(message.photo);
          const bubble = photo ? <Image source={{ uri: photo }} accessibilityLabel={`${own ? 'Your' : `${name}’s`} meetup photo`}
            style={[styles.photo, own && styles.ownPhoto]} />
            : <Bubble own={own} tone={stanley ? 'stanley' : 'person'} text={message.text} last={last}
              label={`${own ? 'You' : stanley ? 'Stanley' : name}: ${message.text}`} />;
          return <Animated.View key={message.id} entering={riseIn} style={[styles.message, last && styles.runEnd]}>
            {/* Stanley's face signs the last of his messages in a run, as a group chat marks who spoke. */}
            {stanley ? <View style={styles.signed}>{last ? <StanleyFace size={28} /> : <View style={styles.faceSpace} />}{bubble}</View> : bubble}
          </Animated.View>;
        })}
      </LayoutAnimationConfig>
    </Thread>
    {match.plan && <Deck open={swiping && match.plan.status === 'choosing' && !place} match={match} plan={match.plan}
      onClose={() => setSwiping(false)} />}
  </View>;
}

/** What the pair has to do next, above the composer. */
function Next({ match, data, group, posted, busy, onSwipe, onPhoto, onBoard }: {
  match: Match; data: Meet; group: string | null; posted: boolean; busy: boolean; onSwipe: () => void; onPhoto: () => void; onBoard: () => void;
}) {
  const calendar = useAction();
  const connect = useConnectCalendar(calendar);
  const plan = match.plan;
  const name = firstName(match.name);
  let body: ReactNode;
  if (data.calendarAvailable && !data.calendar) {
    body = <Callout icon={<CalendarDays size={24} color={stan.accent} weight="fill" aria-hidden />} title="Connect your calendar"
      detail={calendar.error || `Stanley finds a time you and ${name} are both free.`}
      action={<StanButton label="Connect" tone="brand" size="sm" inline arrow={false} disabled={calendar.busy} onPress={() => void connect()} />} />;
  } else if (!plan) {
    body = <Callout title={`Waiting for ${name}’s calendar`} detail="Stanley plans your meetup as soon as it’s connected." />;
  } else if (plan.status === 'scheduling') {
    body = <View style={styles.thinking}><StanleyThinking label={data.calendarAvailable ? 'Checking both calendars and finding spots' : 'Finding times and spots'} /></View>;
  } else if (plan.status === 'failed') {
    body = <Callout title="No free hour this week" detail="Stanley couldn’t find a time you’re both free. He tries again when a calendar changes." />;
  } else if (plan.status === 'planned' && plan.place) {
    body = posted ? <Callout thumb={plan.place} title="You met up!" detail={group ? `Your photo is in @${group}’s Inspo Group.` : 'Your photo is posted.'}
      action={<StanButton label="Leaderboard" tone="cta" size="sm" inline icon={Trophy} arrow={false} onPress={onBoard} />} />
      : <Callout thumb={plan.place} title={plan.place.name} detail={plan.startAt ? dateTime(plan.startAt, TORONTO) : undefined}
        action={<StanButton label="We met up" tone="cta" size="sm" inline icon={Camera} arrow={false} disabled={busy} onPress={onPhoto} />} />;
  } else if (plan.deck.length) {
    // The spots left to swipe, fanned as a little stack: the way into the full-screen deck.
    body = <Press label="Choose a location" hint="Opens the spots to swipe" onPress={onSwipe} sink={0.98} style={styles.callout}>
      <View style={styles.fan}>
        {plan.deck.slice(0, 3).reverse().map((spot, index, shown) => <Image key={spot.name} source={{ uri: spot.imageUrl }}
          style={[styles.fanCard, { left: (shown.length - 1 - index) * 14, transform: [{ rotate: `${[-7, 4, -2][shown.length - 1 - index]}deg` }] }]} />)}
      </View>
      <View style={styles.calloutText}>
        <Text style={styles.calloutTitle}>Choose a location</Text>
        <Text style={styles.calloutDetail} numberOfLines={2}>
          {plan.deck.length} {plan.deck.length === 1 ? 'spot' : 'spots'} to swipe. Heart the one you love.
        </Text>
      </View>
      <ChevronRight size={20} color={stan.accent} weight="bold" aria-hidden />
    </Press>;
  } else {
    body = <Callout title="Your picks are in" detail={plan.partner.swiped ? 'No shared heart yet. Stanley is dealing new spots.' : `If ${name} hearts a spot you hearted, that’s the place.`} />;
  }
  return <View style={styles.next}>{body}</View>;
}

function Callout({ icon, thumb, title, detail, action }: {
  icon?: ReactNode; thumb?: MeetPlace; title: string; detail?: string; action?: ReactNode;
}) {
  return <View style={styles.callout} accessible={!action} accessibilityLabel={action ? undefined : [title, detail].filter(Boolean).join('. ')}>
    {thumb ? <Image source={{ uri: thumb.imageUrl }} style={styles.thumb} /> : icon ?? <MapPin size={24} color={stan.accent} weight="fill" aria-hidden />}
    <View style={styles.calloutText}>
      <Text style={styles.calloutTitle} numberOfLines={1}>{title}</Text>
      {!!detail && <Text style={styles.calloutDetail} numberOfLines={2}>{detail}</Text>}
    </View>
    {action}
  </View>;
}

/** The spots, one at a time across the whole screen: swipe to pass, heart the one you love. */
function Deck({ open, match, plan, onClose }: { open: boolean; match: Match; plan: MeetPlan; onClose: () => void }) {
  const { deck, vote, error } = useSpotVotes(match.userId, plan);
  const name = firstName(match.name);
  const top = deck[0];
  return <Modal visible={open} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose} statusBarTranslucent>
    {/* A sheet is a window of its own, so gestures need their root again. */}
    <GestureHandlerRootView style={styles.deck}>
      <SafeAreaView style={styles.deckBody} edges={['top', 'bottom']}>
        <View style={styles.deckBar}>
          <RoundButton label="Close" icon={X} tone="white" onPress={onClose} />
          <Text style={styles.deckTitle} accessibilityRole="header">Choose a location</Text>
          <Text style={styles.deckCount}>{deck.length ? `${deck.length} left` : ''}</Text>
        </View>
        {top ? <SpotCard key={top.name} tall spot={top} more={deck.length > 1} onVote={choice => vote(top.name, choice)}
          label={`Swipe to pass. Heart the spot you love: if ${name} hearts it too, that’s the place.`} />
          : <View style={styles.deckDone}>
            <Text style={styles.deckDoneTitle}>Your picks are in</Text>
            <Text style={styles.deckHint}>
              {plan.deck.length > deck.length ? 'Checking for a match…' : `If ${name} hearts a spot you hearted, that’s the place.`}
            </Text>
            <StanButton label="Back to your chat" tone="cta" inline onPress={onClose} />
          </View>}
        {!!error && <Feedback error={error} />}
      </SafeAreaView>
    </GestureHandlerRootView>
  </Modal>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: stan.surface },
  pad: { padding: 20 },
  // The thread's own inset.
  pending: { paddingHorizontal: 14, paddingTop: 12 },
  error: { paddingHorizontal: 16, paddingBottom: 8 },
  intro: { alignItems: 'center', gap: 4, paddingTop: 8, paddingBottom: 20 },
  hint: { fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: stan.muted, textAlign: 'center' },
  message: { gap: 6, marginBottom: 2 },
  runEnd: { marginBottom: 10 },
  signed: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  faceSpace: { width: 28 },
  photo: { alignSelf: 'flex-start', width: 220, aspectRatio: 3 / 4, borderRadius: 22, borderCurve: 'continuous', backgroundColor: stan.soft },
  ownPhoto: { alignSelf: 'flex-end' },
  next: { paddingHorizontal: 12, paddingTop: 8 },
  thinking: { paddingHorizontal: 4 },
  // Stan's white card with its soft shadow, sitting on the thread just above the composer.
  callout: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: radius.card,
    borderCurve: 'continuous', backgroundColor: stan.tint },
  calloutText: { flex: 1, minWidth: 0, gap: 2 },
  calloutTitle: { fontFamily: font.bold, fontSize: 17, lineHeight: 22, color: stan.ink },
  calloutDetail: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: stan.muted },
  thumb: { width: 52, height: 52, borderRadius: 14, borderCurve: 'continuous', backgroundColor: stan.tintLine },
  fan: { width: 82, height: 56 },
  fanCard: { position: 'absolute', top: 2, width: 44, height: 52, borderRadius: 12, borderCurve: 'continuous', borderWidth: 2,
    borderColor: stan.surface, backgroundColor: stan.tintLine, boxShadow: shadow.card },
  deck: { flex: 1, backgroundColor: brand[500] },
  deckBody: { flex: 1, gap: 16, paddingHorizontal: 16, paddingBottom: 12 },
  deckBar: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
  deckTitle: { flex: 1, fontFamily: font.heavy, fontSize: 22, lineHeight: 27, letterSpacing: -0.5, color: stan.onBrand, textAlign: 'center' },
  // As wide as the close button, so the title stays centred.
  deckCount: { minWidth: 36, fontFamily: font.bold, fontSize: 13, color: stan.onBrandSoft, textAlign: 'right', fontVariant: ['tabular-nums'] },
  deckDoneTitle: { fontFamily: font.heavy, fontSize: 28, lineHeight: 33, letterSpacing: -0.8, color: stan.onBrand, textAlign: 'center' },
  deckDone: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 24 },
  deckHint: { fontFamily: font.semibold, fontSize: 17, lineHeight: 23, color: stan.onBrandSoft, textAlign: 'center' },
});
