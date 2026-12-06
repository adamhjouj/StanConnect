import { BlurView } from 'expo-blur';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { scheduleOnRN } from 'react-native-worklets';
import { useRuntime } from '../circle/runtime';
import { brand } from '../ui/theme';
import { dismissBanner, markAllRead, markRead, notificationPath, notificationTime, useNotifications, type AppNotification } from './store';

const appIcon = require('../../assets/icon.png');
// Apple's own type and colours, so the banner reads as the system's and not as part of Stan Connect's screens.
const system = Platform.select({
  ios: 'System',
  web: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Helvetica, Arial, sans-serif',
  default: undefined,
});
const SHOWN = 5_000;
const ABOVE = -240;

function useNow(every = 30_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

/** A notification as iOS draws one: the app's icon, a bold title with the time beside it, and the message on frosted glass. */
export function NotificationCard({ item, now, unread }: { item: AppNotification; now: number; unread?: boolean }) {
  return <View style={card.shadow}>
    <View style={card.clip}>
      <BlurView intensity={Platform.OS === 'ios' ? 95 : 40} tint="systemThickMaterialLight" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, card.wash]} />
      <View style={card.row}>
        <Image source={appIcon} style={card.icon} accessibilityIgnoresInvertColors />
        <View style={card.text}>
          <View style={card.head}>
            <Text numberOfLines={1} style={card.title}>{item.title}</Text>
            {unread && <View style={card.dot} />}
            <Text style={card.time}>{notificationTime(item.at, now)}</Text>
          </View>
          <Text numberOfLines={4} style={card.body}>{item.body}</Text>
        </View>
      </View>
    </View>
  </View>;
}

/** Opens what a notification is about, as tapping a push does. */
function useOpen() {
  const { navigate } = useRuntime();
  return useCallback((item: AppNotification) => {
    markRead(item.id);
    const path = notificationPath(item);
    if (path && /^\/[a-z0-9/-]*$/.test(path)) navigate(path);
  }, [navigate]);
}

/** Drops in from the top like a push, stays five seconds, and goes when swiped up. Tapping opens it. */
function Banner({ item }: { item: AppNotification }) {
  const { top } = useSafeAreaInsets();
  const open = useOpen();
  const now = useNow();
  const y = useSharedValue(ABOVE);
  const gone = useSharedValue(false);
  const held = useSharedValue(false);
  const finish = useCallback(() => dismissBanner(item.id), [item.id]);
  const tapped = useCallback(() => open(item), [item, open]);

  const hide = useCallback(() => {
    'worklet';
    if (gone.get()) return;
    gone.set(true);
    y.set(withTiming(ABOVE, { duration: 280, easing: Easing.in(Easing.cubic) }, done => { if (done) scheduleOnRN(finish); }));
  }, [finish, gone, y]);

  useEffect(() => {
    y.set(withSpring(0, { damping: 19, stiffness: 230, mass: 0.9 }));
    AccessibilityInfo.announceForAccessibility(`${item.title}. ${item.body}`);
    let timer: ReturnType<typeof setTimeout>;
    // A finger on the banner keeps it up, as iOS does.
    const later = () => { timer = setTimeout(() => { if (held.get()) later(); else hide(); }, SHOWN); };
    later();
    return () => clearTimeout(timer);
  }, [held, hide, item.body, item.title, y]);

  const pan = usePanGesture({
    activeOffsetY: [-6, 6],
    onBegin: () => { held.set(true); },
    onUpdate: ({ translationY }) => {
      // Up follows the finger; down only gives a little, as a banner does.
      if (!gone.get()) y.set(translationY < 0 ? translationY : Math.sqrt(translationY) * 3);
    },
    onDeactivate: ({ translationY, velocityY }) => {
      if (gone.get()) return;
      if (translationY < -28 || velocityY < -450) hide();
      else y.set(withSpring(0, { damping: 18, stiffness: 260, velocity: velocityY }));
    },
    onFinalize: () => { held.set(false); },
  });
  const tap = useTapGesture({
    onActivate: () => {
      if (gone.get()) return;
      scheduleOnRN(tapped);
      hide();
    },
  });
  const gesture = useCompetingGestures(tap, pan);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));

  const banner = <Animated.View style={[banner_.lift, slide]}>
    <GestureDetector gesture={gesture}>
      <View accessible accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.body}`}
        accessibilityHint="Opens it. Swipe up to dismiss." accessibilityLiveRegion="polite">
        <NotificationCard item={item} now={now} />
      </View>
    </GestureDetector>
  </Animated.View>;

  // On iOS it floats above sheets and menus too, in a window of its own that only the banner takes touches in.
  if (Platform.OS === 'ios') return <FullWindowOverlay>
    <GestureHandlerRootView style={[banner_.place, { top: Math.max(top - 4, 8) }]}>{banner}</GestureHandlerRootView>
  </FullWindowOverlay>;
  return <View pointerEvents="box-none" style={[banner_.place, { top: Math.max(top + 6, 10) }]}>{banner}</View>;
}

/** The banner for the next notification that came in while the app was open. */
export function NotificationBanners() {
  const { banners } = useNotifications();
  const next = banners[0];
  return next ? <Banner key={next.id} item={next} /> : null;
}

/** Notification Center, under the bell on Profile: every notification of the last week, newest first, on Stan's deepest purple. */
export function NotificationsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { items } = useNotifications();
  const { top, bottom } = useSafeAreaInsets();
  const openItem = useOpen();
  const now = useNow();
  const [unreadWhenOpened, setUnreadWhenOpened] = useState<ReadonlySet<string>>(new Set());
  const latest = useRef(items);
  useEffect(() => { latest.current = items; }, [items]);

  // Looking is reading: the badge clears as the list opens, and what was new keeps its dot until it closes.
  useEffect(() => {
    if (!open) return;
    setUnreadWhenOpened(new Set(latest.current.filter(item => !item.read).map(item => item.id)));
    markAllRead();
  }, [open]);

  const sheet = Platform.OS === 'ios';
  return <Modal visible={open} onRequestClose={onClose} animationType="slide"
    presentationStyle={sheet ? 'pageSheet' : 'fullScreen'} transparent={false}>
    <View style={[list.page, !sheet && { paddingTop: top }]}>
      <View style={list.bar}>
        <Text accessibilityRole="header" style={list.heading}>Notifications</Text>
        <Pressable accessibilityRole="button" onPress={onClose} hitSlop={12}
          style={({ pressed }) => [list.done, pressed && { opacity: 0.6 }]}>
          <Text style={list.doneText}>Done</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={[list.content, { paddingBottom: Math.max(bottom, 16) + 24 }]}>
        {items.length === 0 ? <Quiet>No Notifications</Quiet> : items.map(item =>
          <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.body}`}
            onPress={() => { onClose(); openItem(item); }} style={({ pressed }) => [list.item, pressed && list.pressed]}>
            <NotificationCard item={item} now={now} unread={unreadWhenOpened.has(item.id) || !item.read} />
          </Pressable>)}
        {items.length > 0 && <Quiet>No Older Notifications</Quiet>}
      </ScrollView>
    </View>
  </Modal>;
}

function Quiet({ children }: { children: ReactNode }) {
  return <Text style={list.quiet}>{children}</Text>;
}

/** The bell's count, in the red iOS badges an app icon with. */
export function NotificationBadge({ count }: { count: number }) {
  if (!count) return null;
  return <View style={badge.pill} pointerEvents="none" aria-hidden>
    <Text allowFontScaling={false} style={badge.text}>{count > 99 ? '99+' : count}</Text>
  </View>;
}

const ink = '#000';
const secondary = 'rgba(60, 60, 67, 0.6)';
const card = StyleSheet.create({
  shadow: {
    borderRadius: 24, borderCurve: 'continuous', backgroundColor: 'transparent',
    boxShadow: '0 8px 28px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.06)',
  },
  clip: { borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden' },
  wash: { backgroundColor: 'rgba(250, 250, 252, 0.72)' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13, paddingLeft: 13, paddingRight: 16 },
  icon: { width: 38, height: 38, borderRadius: 9, borderCurve: 'continuous' },
  text: { flex: 1, minWidth: 0, gap: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flexShrink: 1, fontFamily: system, fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: -0.24, color: ink },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#007aff' },
  time: { marginLeft: 'auto', fontFamily: system, fontSize: 13, lineHeight: 18, letterSpacing: -0.08, color: secondary },
  body: { fontFamily: system, fontSize: 15, lineHeight: 20, letterSpacing: -0.24, color: ink },
});

const banner_ = StyleSheet.create({
  place: { position: 'absolute', left: 8, right: 8, zIndex: 1000, alignItems: 'center' },
  lift: { width: '100%', maxWidth: 500 },
});

const list = StyleSheet.create({
  page: { flex: 1, backgroundColor: brand[950] },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
  heading: { flex: 1, fontFamily: system, fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: 0.37, color: '#fff' },
  done: { paddingVertical: 6, paddingLeft: 12 },
  doneText: { fontFamily: system, fontSize: 17, fontWeight: '600', letterSpacing: -0.43, color: '#fff' },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 8, paddingTop: 12, gap: 8 },
  item: { borderRadius: 24 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
  quiet: { fontFamily: system, fontSize: 15, lineHeight: 20, letterSpacing: -0.24, color: 'rgba(235, 235, 245, 0.6)',
    textAlign: 'center', paddingVertical: 20 },
});

const badge = StyleSheet.create({
  pill: { position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#ff3b30' },
  text: { fontFamily: system, fontSize: 13, lineHeight: 16, fontWeight: '600', color: '#fff', fontVariant: ['tabular-nums'] },
});
