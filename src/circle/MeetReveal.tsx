import { stan } from '../ui/theme';
import { StatusBar } from 'expo-status-bar';
import { PressableFeedback } from 'heroui-native/pressable-feedback';
import { useEffect, useState, type ReactNode } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Line, RadialGradient, Stop } from 'react-native-svg';
import type { Meet, MeetPlace } from '../../web/lib/contracts/meet';
import type { Me } from '../../web/lib/contracts/member';
import { ArrowUpRight, MapPin } from '../ui/glyphs';
import { brandTypeface } from '../ui/BrandLockup';
import { Avatar, Button, Loading, NotFound, ReadError } from '../ui/Kit';
import { buttonFeedback, easeOut } from '../ui/nativeMotion';
import { useRead } from './runtime';

const motion = { reduceMotion: ReduceMotion.System };
const INK = '#110d24';
const GLOW = 520;
const LILAC = '#c9c1ff';
const FACE = 68;
// How far the two faces overlap once they meet.
const OVERLAP = 18;
const colors = ['#ffffff', LILAC, '#8b7cf6', stan.accent];
// Fixed, not random, so the burst looks the same on every device.
const sparks = Array.from({ length: 18 }, (_, index) => ({
  angle: (index / 18) * Math.PI * 2 + (index % 3) * 0.17,
  distance: 90 + ((index * 37) % 80),
  size: 4 + ((index * 5) % 7),
  color: colors[index % colors.length],
}));

export function MeetRevealPage({ me, userId, onClose }: { me: Me; userId: string; onClose: () => void }) {
  const { data, error, refresh } = useRead<Meet>('/meet');
  const own = useRead<{ avatar: string | null }>(me.instagramHandle ? '/me/avatar' : null).data?.avatar;
  const match = data?.matches.find(item => item.userId === userId);
  const you = me.profile?.displayName || me.instagramHandle || 'You';
  return match?.plan?.place ? <Reveal you={{ name: you, uri: own }} partner={match.name} place={match.plan.place} onClose={onClose} />
    : <SafeAreaView className="flex-1 gap-4 px-5 py-4">
      <Button tone="secondary" onClick={onClose}>Back to Meet</Button>
      {error ? <ReadError error={error} retry={refresh} /> : data ? <NotFound /> : <Loading />}
    </SafeAreaView>;
}

/**
 * The moment a meetup is agreed: your face and theirs speed in from either side and meet, the meeting lights up,
 * and the spot lands under them as a ticket.
 */
function Reveal({ you, partner, place, onClose }: {
  you: { name: string; uri?: string | null }; partner: string; place: MeetPlace; onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const [failed, setFailed] = useState(false);
  // Every spot has a photo; the name alone stands in only if it fails to load.
  const photo = !!place.imageUrl && !failed;
  const ticketWidth = Math.min(width - 40, 360);
  const photoHeight = Math.min(ticketWidth * 0.62, height * 0.25);
  const fade = useSharedValue(0);
  const meet = useSharedValue(0);
  const burst = useSharedValue(0);
  const text = useSharedValue(0);

  useEffect(() => {
    // A fade is not movement, so Reduce Motion keeps it.
    fade.value = withTiming(1, { duration: 260, easing: easeOut, reduceMotion: ReduceMotion.Never });
    // The two faces speed into each other, then the meeting lights up. The one curve here that starts slow:
    // the faces have to gather speed for the burst to read as an impact.
    meet.value = withDelay(150, withTiming(1, { duration: 650, easing: Easing.bezier(0.55, 0, 0.75, 0.2), ...motion }));
    burst.value = withDelay(800, withTiming(1, { duration: 1300, easing: easeOut, ...motion }));
    text.value = withDelay(850, withTiming(1, { duration: 1200, easing: Easing.out(Easing.quad), ...motion }));
  }, [burst, fade, meet, text]);

  const backdrop = useAnimatedStyle(() => ({ opacity: fade.value }));
  const glow = useAnimatedStyle(() => ({
    opacity: interpolate(burst.value, [0, 0.25, 1], [0, 1, 0.75]),
    transform: [{ scale: interpolate(burst.value, [0, 1], [0.3, 1]) }],
  }));
  const ring = useAnimatedStyle(() => ({
    opacity: interpolate(burst.value, [0, 0.04, 0.55], [0, 0.9, 0], 'clamp'),
    transform: [{ scale: interpolate(burst.value, [0, 1], [0.4, 4]) }],
  }));
  const core = useAnimatedStyle(() => ({
    opacity: interpolate(burst.value, [0, 0.03, 0.3], [0, 0.9, 0], 'clamp'),
    transform: [{ scale: interpolate(burst.value, [0, 0.08, 0.3], [0.3, 1.6, 0.4], 'clamp') }],
  }));
  const travel = width * 0.6;
  const rest = (FACE - OVERLAP) / 2;
  // The faces recoil a touch on impact, so the meeting has weight.
  const left = useAnimatedStyle(() => ({
    opacity: interpolate(meet.value, [0, 0.05], [0, 1], 'clamp'),
    transform: [{ translateX: -rest - travel * (1 - meet.value) - interpolate(burst.value, [0, 0.08, 0.3], [0, 5, 0], 'clamp') },
      { scale: 0.7 + meet.value * 0.3 }],
  }));
  const right = useAnimatedStyle(() => ({
    opacity: interpolate(meet.value, [0, 0.05], [0, 1], 'clamp'),
    transform: [{ translateX: rest + travel * (1 - meet.value) + interpolate(burst.value, [0, 0.08, 0.3], [0, 5, 0], 'clamp') },
      { scale: 0.7 + meet.value * 0.3 }],
  }));

  return <View style={styles.screen}>
    <StatusBar style="light" />
    <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
    </Animated.View>
    <SafeAreaView style={styles.content} edges={['top', 'bottom']} pointerEvents="box-none">
      {/* Where the two faces meet, and the light that meeting gives off. */}
      <View style={styles.pair} pointerEvents="none" accessible accessibilityLabel={`${you.name} and ${partner}`}>
        <View style={styles.anchor}>
          <Animated.View style={[styles.point, centered(GLOW), glow]}>
            <Svg width={GLOW} height={GLOW}>
              <Defs>
                <RadialGradient id="meet-glow" cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor="#8b7cff" stopOpacity={0.65} />
                  <Stop offset="0.4" stopColor={stan.accent} stopOpacity={0.28} />
                  <Stop offset="1" stopColor={stan.accent} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle cx={GLOW / 2} cy={GLOW / 2} r={GLOW / 2} fill="url(#meet-glow)" />
            </Svg>
          </Animated.View>
          <Animated.View style={[styles.ring, centered(FACE), ring]} />
          {sparks.map(spark => <Spark key={spark.angle} burst={burst} {...spark} />)}
          <Animated.View style={[styles.point, centered(FACE), left]}><Face name={you.name} uri={you.uri} /></Animated.View>
          <Animated.View style={[styles.point, centered(FACE), right]}><Face name={partner} /></Animated.View>
          <Animated.View style={[styles.core, centered(36), core]} />
        </View>
      </View>
      <Rise progress={text} at={0.1}><Text style={styles.set} accessibilityRole="header">It’s set.</Text></Rise>

      {/* The spot as a ticket: its photo, then where and why, torn along a perforation from who picked it. */}
      <Rise progress={text} at={0.18} grow>
        <View style={[styles.ticket, { width: ticketWidth }]}>
          {photo && <Image source={{ uri: place.imageUrl }} onError={() => setFailed(true)} resizeMode="cover"
            accessibilityLabel={`Photo of ${place.name}`} style={[styles.photo, { height: photoHeight }]} />}
          <View style={styles.ticketBody}>
            <Text style={styles.lead}>The meetup is at</Text>
            <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.title}>{place.name}</Text>
            {place.address ? <View style={styles.addressRow}>
              <MapPin size={15} color="rgba(255,255,255,0.6)" aria-hidden />
              <Text style={styles.address}>{place.address}</Text>
            </View> : null}
          </View>
          <View style={styles.perforation}>
            <View style={[styles.notch, styles.notchLeft]} />
            {/* Drawn, since iOS won't dash one side of a border. */}
            <Svg height={2} style={styles.dashes}>
              <Line x1="0" y1="1" x2="100%" y2="1" stroke="rgba(255,255,255,0.22)" strokeWidth={1.5} strokeDasharray="6 5" />
            </Svg>
            <View style={[styles.notch, styles.notchRight]} />
          </View>
          <Text style={styles.picked}>You and {partner} both picked it.</Text>
        </View>
      </Rise>

      <Rise progress={text} at={0.45}>
        <View style={[styles.actions, { width: ticketWidth }]}>
          <PressableFeedback animation={buttonFeedback} accessibilityRole="link" style={styles.maps}
            onPress={() => void Linking.openURL(place.mapsUrl).catch(() => {})}>
            <Text style={styles.mapsText}>Open in Maps</Text>
            <ArrowUpRight size={18} color={stan.ink} aria-hidden />
          </PressableFeedback>
          <PressableFeedback animation={buttonFeedback} accessibilityRole="button" onPress={onClose} style={styles.done}>
            <Text style={styles.doneText}>Done</Text>
          </PressableFeedback>
        </View>
      </Rise>
    </SafeAreaView>
  </View>;
}

function Face({ name, uri }: { name: string; uri?: string | null }) {
  const [failed, setFailed] = useState(false);
  return <View style={styles.face}>
    {uri && !failed ? <Image source={{ uri }} onError={() => setFailed(true)} style={styles.faceImage} accessible={false} />
      : <Avatar name={name} size={FACE - 6} />}
  </View>;
}

/** Fades and lifts its child in once `progress` passes `at`; `grow` lands it from slightly larger, out of the flash. */
function Rise({ progress, at, grow = false, children }: { progress: SharedValue<number>; at: number; grow?: boolean; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [at, at + 0.3], [0, 1], 'clamp'),
    transform: grow
      ? [{ scale: interpolate(progress.value, [at, at + 0.45], [1.25, 1], 'clamp') }]
      : [{ translateY: interpolate(progress.value, [at, at + 0.4], [14, 0], 'clamp') }],
  }));
  // Above the stage, so the glow never covers the words.
  return <Animated.View style={[styles.above, style]}>{children}</Animated.View>;
}

function Spark({ burst, angle, distance, size, color }: { burst: SharedValue<number> } & typeof sparks[number]) {
  const style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: interpolate(t, [0, 0.12, 0.7, 1], [0, 1, 0.8, 0]),
      transform: [
        { translateX: Math.cos(angle) * distance * t },
        { translateY: Math.sin(angle) * distance * t * 0.8 },
        { scale: interpolate(t, [0, 0.2, 1], [0.3, 1.2, 0.5]) },
      ],
    };
  });
  return <Animated.View style={[styles.point, centered(size), { backgroundColor: color }, style]} />;
}

const centered = (size: number) => ({ width: size, height: size, left: -size / 2, top: -size / 2, borderRadius: size / 2 });

const styles = StyleSheet.create({
  screen: { flex: 1 },
  backdrop: { backgroundColor: INK },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, gap: 14 },
  pair: { height: FACE + 28, alignSelf: 'stretch', zIndex: 0 },
  anchor: { position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 },
  point: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 2, borderColor: 'rgba(255,255,255,0.8)' },
  core: { position: 'absolute', backgroundColor: '#fff' },
  // A dark rim, so where the two faces overlap still reads as two.
  face: { width: FACE, height: FACE, borderRadius: FACE / 2, borderWidth: 3, borderColor: INK, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center', backgroundColor: stan.tint },
  faceImage: { width: FACE - 6, height: FACE - 6, borderRadius: (FACE - 6) / 2 },
  set: { ...brandTypeface, fontSize: 30, lineHeight: 36, letterSpacing: -1, color: '#fff', textAlign: 'center' },
  above: { zIndex: 1 },
  ticket: { overflow: 'hidden', borderRadius: 26, borderCurve: 'continuous', backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.16)' },
  photo: { width: '100%', backgroundColor: 'rgba(255,255,255,0.06)' },
  ticketBody: { gap: 6, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 14 },
  lead: { fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: LILAC },
  title: { ...brandTypeface, fontSize: 30, lineHeight: 35, letterSpacing: -1, color: '#fff' },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  address: { flexShrink: 1, fontSize: 15, lineHeight: 20, color: 'rgba(255,255,255,0.72)' },
  perforation: { height: 20, flexDirection: 'row', alignItems: 'center' },
  notch: { width: 20, height: 20, borderRadius: 10, backgroundColor: INK },
  notchLeft: { marginLeft: -10 },
  notchRight: { marginRight: -10 },
  dashes: { flex: 1, marginHorizontal: 6 },
  picked: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 18, fontSize: 14, lineHeight: 19, color: 'rgba(255,255,255,0.6)' },
  actions: { marginTop: 8, gap: 4 },
  maps: { minHeight: 54, flexDirection: 'row', gap: 6, borderRadius: 27, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  mapsText: { ...brandTypeface, fontSize: 17, color: stan.ink },
  done: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  doneText: { color: 'rgba(255,255,255,0.72)', fontSize: 16, fontWeight: '600' },
});
