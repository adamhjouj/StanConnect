import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Typography } from 'heroui-native/text';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Me } from '../../web/lib/contracts/member';
import { enrichProfile, type StanleyInput, type StanleyReply } from '../../web/lib/contracts/stanley';
import { pageVisible } from '../ui/environment';
import { Button, Panel } from '../ui/Kit';
import { font, radius, shadow, stan } from '../ui/theme';
import { onboardingProgress } from './onboardingProgress';
import { RequestError, requestUuid, useRuntime } from './runtime';
import { StanleyFace, StanleyThinking } from './Stanley';

export type StanleyNote = { id: string; from: 'me' | 'stanley'; text: string; at: number };
type Ask = { id: string; at: number; input: StanleyInput; handle?: string };
type State = { notes: StanleyNote[]; asks: Ask[]; seen: number; city: string | null; enriched: boolean };

const empty: State = { notes: [], asks: [], seen: 0, city: null, enriched: false };
const giveUpAfter = 10 * 60_000;
const listeners = new Set<() => void>();
let owner: string | null = null;
let state = empty;
let ready = Promise.resolve();

// ponytail: the conversation lives on this device; move it to the database if members want it on every device.
function update(change: (current: State) => Partial<State>) {
  state = { ...state, ...change(state) };
  listeners.forEach(listener => listener());
  if (owner) void AsyncStorage.setItem(`stan-connect:stanley:${owner}`, JSON.stringify(state)).catch(() => {});
}

function open(userId: string) {
  if (owner === userId) return ready;
  owner = userId;
  state = empty;
  listeners.forEach(listener => listener());
  ready = AsyncStorage.getItem(`stan-connect:stanley:${userId}`).then(saved => {
    if (!saved || owner !== userId) return;
    state = { ...empty, ...JSON.parse(saved) as Partial<State> };
    listeners.forEach(listener => listener());
  }).catch(() => {});
  return ready;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const useStanley = () => useSyncExternalStore(subscribe, () => state);
export const stanleyCity = () => state.city;
export const markStanleySeen = () => update(() => ({ seen: Date.now() }));

const note = (from: StanleyNote['from'], text: string): StanleyNote => ({ id: requestUuid(), from, text, at: Date.now() });
const say = (text: string) => update(current => ({ notes: [...current.notes, note('stanley', text)].slice(-50) }));
const list = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0];

export async function askStanley(userId: string, input: StanleyInput, mine?: string) {
  await open(userId);
  update(current => ({
    asks: [...current.asks, { id: requestUuid(), at: Date.now(), input }],
    notes: mine ? [...current.notes, note('me', mine)].slice(-50) : current.notes,
  }));
}

function canDraft(me: Me) {
  const { step } = onboardingProgress(me);
  if (step === 'instagram' || step === 'stanley') return false;
  const profile = me.profile;
  return !profile?.displayName || !profile.bio || !profile.city || !profile.stage || !profile.links.length
    || !profile.nicheTags.length || !profile.formatTags.length
    || !profile.strengthTags.length || !profile.needTags.length;
}

// ponytail: checks the city whenever the app opens; background tracking needs expo-task-manager and Always location.
async function locate(userId: string) {
  if (!(await Location.getForegroundPermissionsAsync()).granted) return;
  const position = await Location.getLastKnownPositionAsync({ maxAge: 30 * 60_000 })
    ?? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
  const [place] = await Location.reverseGeocodeAsync(position.coords);
  const city = (place?.city ?? place?.subregion ?? place?.region)?.trim().slice(0, 80);
  await open(userId);
  if (!city || city === state.city) return;
  update(() => ({ city }));
  await askStanley(userId, { kind: 'nearby', city });
}

/** Runs Stanley's requests for the signed-in member and follows their city while location is on. */
export function useStanleyAgent(me: Me | undefined) {
  const { request, refresh } = useRuntime();
  const userId = me?.userId;
  const handle = me?.instagramHandle;
  const draft = Boolean(me && canDraft(me));
  const attempted = useRef<string | null>(null);

  useEffect(() => {
    if (!userId || !handle || !draft) return;
    let active = true;
    const account = `${userId}:${handle}`;
    void open(userId).then(() => {
      if (!active || owner !== userId || state.enriched || attempted.current === account) return;
      attempted.current = account;
      if (state.asks.some(item => item.input.kind === 'profile')) return;
      update(current => ({ asks: [...current.asks, { id: requestUuid(), at: Date.now(), input: { kind: 'profile' }, handle }] }));
    });
    return () => { active = false; };
  }, [draft, handle, userId]);

  useEffect(() => {
    if (!userId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const active = () => !stopped && owner === userId;

    async function land({ input, handle }: Ask, reply: StanleyReply) {
      if (input.kind === 'chat') {
        say(reply.status === 'ready' ? reply.answer : 'I couldn’t answer that just now. Try again in a minute.');
      } else if (input.kind === 'nearby' && reply.status === 'ready') {
        say(reply.answer);
        await Notifications.scheduleNotificationAsync({ trigger: null, content: {
          title: `Stanley · creators in ${input.city}`, body: reply.answer.slice(0, 160), data: { path: '/feed/stanley' },
        } }).catch(() => {});
      } else if (input.kind === 'profile' && reply.status === 'ready' && reply.draft) {
        const account = await request<Me>('/me');
        if (!active() || account.userId !== userId || !account.instagramHandle || (handle && account.instagramHandle !== handle)) return;
        const changes = enrichProfile(account, reply.draft);
        if (changes) {
          await request('/me/profile', 'PUT', changes.input, requestUuid());
          if (!active()) return;
          refresh();
          say(`I filled in your ${list(changes.filled)} from your recent posts. Edit anything that’s off on your profile.`);
        }
        update(() => ({ enriched: true }));
      }
    }

    async function settle(item: Ask) {
      let reply: StanleyReply;
      try {
        reply = Date.now() - item.at > giveUpAfter ? { status: 'failed' }
          : await request<StanleyReply>('/me/stanley', 'POST', item.input, item.id);
      } catch (error) {
        // Network trouble retries on the next tick. A rejected request would fail again.
        if (!(error instanceof RequestError && error.status && error.status < 500)) return;
        reply = { status: 'failed' };
      }
      if (!active() || reply.status === 'pending') return;
      try {
        await land(item, reply);
      } catch (error) {
        // Re-read before retrying a profile save so a concurrent edit is kept.
        if (item.input.kind === 'profile' && !(error instanceof RequestError && error.status && error.status < 500
          && error.code !== 'stale_version')) return;
      }
      if (!active()) return;
      update(current => ({ asks: current.asks.filter(entry => entry.id !== item.id) }));
    }

    async function tick() {
      await open(userId!);
      if (pageVisible()) for (const item of state.asks) if (active()) await settle(item);
      if (!stopped) timer = setTimeout(tick, 4000);
    }
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [refresh, request, userId]);

  useEffect(() => {
    if (!userId || !handle || Platform.OS === 'web') return;
    void locate(userId).catch(() => {});
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'active') void locate(userId).catch(() => {});
    });
    return () => subscription.remove();
  }, [handle, userId]);
}

/** Stanley's profile progress and optional location alerts. */
export function StanleyCard({ me }: { me: Me }) {
  const { navigate } = useRuntime();
  const { asks } = useStanley();
  const [permission, setPermission] = useState<Location.LocationPermissionResponse>();
  const native = Platform.OS !== 'web';

  useEffect(() => {
    if (!native) return;
    Location.getForegroundPermissionsAsync().then(setPermission, () => {});
  }, [native]);

  if (!me.instagramHandle) return null;
  const filling = asks.some(item => item.input.kind === 'profile');
  const blocked = permission?.status === 'denied' && !permission.canAskAgain;

  async function turnOn() {
    const result = await Location.requestForegroundPermissionsAsync();
    setPermission(result);
    if (!result.granted) return;
    await Notifications.requestPermissionsAsync().catch(() => {});
    await locate(me.userId).catch(() => {});
  }

  return <Panel>
    <View className="flex-row items-center gap-3">
      <StanleyFace />
      <View className="min-w-0 flex-1" style={{ gap: 2 }}>
        <Typography weight="semibold">Stanley</Typography>
        <Typography type="body-sm" color="muted">
          {filling ? 'I’m filling in your profile from your public Instagram posts.' : 'You can edit your profile at any time.'}
        </Typography>
      </View>
    </View>
    {filling && <StanleyThinking label="Reading your posts" />}
    {permission && !permission.granted && <>
      <Typography>Turn on location and I’ll tell you about creators worth meeting near you, including when you travel.</Typography>
      <Button onClick={() => void (blocked ? Linking.openSettings() : turnOn())}>
        {blocked ? 'Allow location in Settings' : 'Turn on location'}
      </Button>
    </>}
    <Button tone="secondary" onClick={() => navigate('/feed/stanley')}>Talk to Stanley</Button>
  </Panel>;
}

/** Home's Stanley button, with the latest thing Stanley said. */
/** Stanley's conversation, pinned like one in Messages: his face, his last word and a dot when it's new. */
export function StanleyButton() {
  const { navigate } = useRuntime();
  const { notes, asks, seen } = useStanley();
  const last = notes.findLast(item => item.from === 'stanley');
  const unread = notes.some(item => item.from === 'stanley' && item.at > seen);
  const preview = asks.length ? 'Working on it…' : last?.text ?? 'Ask me about your content or who to meet.';
  return <Pressable accessibilityRole="link" accessibilityLabel={`Stanley${unread ? ', new message' : ''}. ${preview}`}
    onPress={() => navigate('/feed/stanley')} unstable_pressDelay={100}
    style={({ pressed }) => [chat.row, pressed && chat.pressed]}>
    <StanleyFace size={52} />
    {/* Stanley talks to you in a speech bubble, as Stan's own assistant does. */}
    <View style={chat.bubble}>
      <View style={chat.top}>
        <Text style={chat.name}>Stanley</Text>
        {unread && <View style={chat.dot} />}
      </View>
      <Text style={chat.preview} numberOfLines={2}>{preview}</Text>
    </View>
  </Pressable>;
}

const chat = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, paddingVertical: 4 },
  pressed: { opacity: 0.7, transform: [{ scale: 0.98 }] },
  bubble: { flex: 1, minWidth: 0, gap: 2, paddingHorizontal: 16, paddingVertical: 12, borderRadius: radius.card,
    borderBottomLeftRadius: 6, borderCurve: 'continuous', backgroundColor: stan.surface, boxShadow: shadow.card },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 16, lineHeight: 21, fontFamily: font.semibold, color: stan.ink },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: stan.accent },
  preview: { fontFamily: font.regular, fontSize: 15, lineHeight: 20, color: stan.muted },
});
