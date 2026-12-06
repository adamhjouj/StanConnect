import { brand, font, palette, radius, shadow, stan, type } from '../ui/theme';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Line, RadialGradient, Stop } from 'react-native-svg';
import type { Meet, MeetPlace } from '../../web/lib/contracts/meet';
import type { Me } from '../../web/lib/contracts/member';
import { CalendarDays, MapPin } from '../ui/glyphs';
import { Button, NotFound, ReadError, Waiting } from '../ui/Kit';
import { easeOut } from '../ui/nativeMotion';
import { PersonAvatar, StanButton } from '../ui/StanKit';
import { firstName } from './Leaderboard';
import { dateTime, TORONTO, useRead } from './runtime';

const motion = { reduceMotion: ReduceMotion.System };
// The moment happens on Stan's purple, the colour their pages are, with their mint, yellow and white for the burst.
const SURFACE = brand[500];
const GLOW = 520;
const FACE = 68;
// How far the two faces overlap once they meet.
const OVERLAP = 18;
const colors = [stan.onBrand, stan.cta, palette.gold, brand[200]];
// Fixed, not random, so the burst looks the same on every device.
const sparks = Array.from({ length: 18 }, (_, index) => ({
  angle: (index / 18) * Math.PI * 2 + (index % 3) * 0.17,
  distance: 90 + ((index * 37) % 80),
  size: 4 + ((index * 5) % 7),
  color: colors[index % colors.length],
}));

/**
 * The two moments of a match, on one screen: both of you want to meet, and later, the spot you both picked. Which one
 * shows depends on whether the pair has a spot yet.
 */
export function MeetRevealPage({ me, userId, onClose, onChat }: { me: Me; userId: string; onClose: () => void; onChat: () => void }) {
  const { data, error, refresh } = useRead<Meet>('/meet');
  const own = useRead<{ avatar: string | null }>(me.instagramHandle ? '/me/avatar' : null).data?.avatar;
  const match = data?.matches.find(item => item.userId === userId);
  const you = me.profile?.displayName || me.instagramHandle || 'You';
  return match ? <Reveal you={{ name: you, uri: own }} partner={{ name: match.name, handle: match.handle }} place={match.plan?.place ?? null}
    when={match.plan?.startAt ?? null} calendars={Boolean(data?.calendar)} onClose={onClose} onChat={onChat} />
    : <SafeAreaView className="flex-1 gap-4 px-5 py-4">
      <Button tone="secondary" onClick={onClose}>Back to Meet</Button>
      {error ? <ReadError error={error} retry={refresh} /> : data ? <NotFound /> : <Waiting />}
    </SafeAreaView>;
}

/**
 * Your face and theirs speed in from either side and meet, and the meeting lights up. With a spot, it lands under them
 * as a ticket: the meetup is agreed. Without one, you have only just both said yes, and the way on is your chat.
 */
function Reveal({ you, partner: other, place, when, calendars, onClose, onChat }: {
  you: { name: string; uri?: string | null }; partner: { name: string; handle: string | null }; place: MeetPlace | null;
  when: string | null; /** Both calendars were checked for the time. */ calendars: boolean; onClose: () => void; onChat: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const [failed, setFailed] = useState(false);
  const partner = firstName(other.name);
  // Every spot has a photo; the name alone stands in only if it fails to load.
  const photo = !!place?.imageUrl && !failed;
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
      <View style={styles.pair} pointerEvents="none" accessible accessibilityLabel={`${you.name} and ${other.name}`}>
        <View style={styles.anchor}>
          <Animated.View style={[styles.point, centered(GLOW), glow]}>
            <Svg width={GLOW} height={GLOW}>
              <Defs>
                <RadialGradient id="meet-glow" cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor={stan.onBrand} stopOpacity={0.55} />
                  <Stop offset="0.4" stopColor={brand[300]} stopOpacity={0.3} />
                  <Stop offset="1" stopColor={brand[300]} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle cx={GLOW / 2} cy={GLOW / 2} r={GLOW / 2} fill="url(#meet-glow)" />
            </Svg>
          </Animated.View>
          <Animated.View style={[styles.ring, centered(FACE), ring]} />
          {sparks.map(spark => <Spark key={spark.angle} burst={burst} {...spark} />)}
          <Animated.View style={[styles.point, centered(FACE), left]}><Face name={you.name} uri={you.uri} /></Animated.View>
          <Animated.View style={[styles.point, centered(FACE), right]}><Face name={other.name} handle={other.handle} /></Animated.View>
          <Animated.View style={[styles.core, centered(36), core]} />
        </View>
      </View>
      <Rise progress={text} at={0.1}>
        <Text style={styles.set} accessibilityRole="header">{place ? 'It’s set.' : 'It’s a match!'}</Text>
      </Rise>

      {!place && <>
        <Rise progress={text} at={0.18} grow>
          <View style={[styles.ticket, { width: ticketWidth }]}>
            <View style={styles.ticketBody}>
              <Text style={type.eyebrow}>You both said yes</Text>
              <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.title}>You and {partner} want to meet</Text>
            </View>
            <Text style={styles.picked}>Stanley opened a private chat for the two of you. He’s finding a time you’re both free and spots to meet at.</Text>
          </View>
        </Rise>
        <Rise progress={text} at={0.45}>
          <View style={[styles.actions, { width: ticketWidth }]}>
            <StanButton label={`Chat with ${partner}`} tone="cta" size="lg" wide onPress={onChat} />
            <StanButton label="Later" tone="onBrand" arrow={false} wide onPress={onClose} />
          </View>
        </Rise>
      </>}

      {/* The spot as a ticket: its photo, then where and why, torn along a perforation from who picked it. */}
      {place && <><Rise progress={text} at={0.18} grow>
        <View style={[styles.ticket, { width: ticketWidth }]}>
          {photo && <Image source={{ uri: place.imageUrl }} onError={() => setFailed(true)} resizeMode="cover"
            accessibilityLabel={`Photo of ${place.name}`} style={[styles.photo, { height: photoHeight }]} />}
          <View style={styles.ticketBody}>
            <Text style={type.eyebrow}>The meetup is at</Text>
            <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.title}>{place.name}</Text>
            {place.address ? <View style={styles.addressRow}>
              <MapPin size={16} color={stan.accent} weight="fill" aria-hidden />
              <Text style={styles.address}>{place.address}</Text>
            </View> : null}
            {when ? <View style={styles.addressRow}>
              <CalendarDays size={16} color={stan.accent} weight="fill" aria-hidden />
              <Text style={styles.address}>{dateTime(when, TORONTO)}</Text>
            </View> : null}
          </View>
          <View style={styles.perforation}>
            <View style={[styles.notch, styles.notchLeft]} />
            {/* Drawn, since iOS won't dash one side of a border. */}
            <Svg height={2} style={styles.dashes}>
              <Line x1="0" y1="1" x2="100%" y2="1" stroke={stan.line} strokeWidth={2} strokeDasharray="6 5" />
            </Svg>
            <View style={[styles.notch, styles.notchRight]} />
          </View>
          <Text style={styles.picked}>You and {partner} both picked it{when && calendars ? ', and your calendars are both free then' : ''}.</Text>
        </View>
      </Rise>

      <Rise progress={text} at={0.45}>
        <View style={[styles.actions, { width: ticketWidth }]}>
          <StanButton label={`Back to your chat with ${partner}`} tone="cta" size="lg" wide onPress={onChat} />
          <StanButton label="Open in Maps" tone="onBrand" arrow={false} wide onPress={() => void Linking.openURL(place.mapsUrl).catch(() => {})} />
        </View>
      </Rise></>}
    </SafeAreaView>
  </View>;
}

function Face({ name, uri, handle }: { name: string; uri?: string | null; handle?: string | null }) {
  return <View style={styles.face}><PersonAvatar name={name} uri={uri} handle={handle} size={FACE - 6} /></View>;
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
  backdrop: { backgroundColor: SURFACE },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, gap: 14 },
  pair: { height: FACE + 28, alignSelf: 'stretch', zIndex: 0 },
  anchor: { position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 },
  point: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 3, borderColor: stan.cta },
  core: { position: 'absolute', backgroundColor: stan.onBrand },
  // A white rim, as Stan rings faces on colour, so where the two overlap still reads as two.
  face: { width: FACE, height: FACE, borderRadius: FACE / 2, borderWidth: 3, borderColor: stan.onBrand, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center', backgroundColor: stan.tint },
  set: { fontFamily: font.heavy, fontSize: 40, lineHeight: 46, letterSpacing: -1.2, color: stan.onBrand, textAlign: 'center' },
  above: { zIndex: 1 },
  // Stan's white card on its purple, turned a little, as the cards in their hero sit.
  ticket: { overflow: 'hidden', borderRadius: radius.large, borderCurve: 'continuous', backgroundColor: stan.surface,
    boxShadow: shadow.onBrand, transform: [{ rotate: '-2deg' }] },
  photo: { width: '100%', backgroundColor: stan.soft },
  ticketBody: { gap: 6, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 14 },
  title: { fontFamily: font.heavy, fontSize: 30, lineHeight: 35, letterSpacing: -0.8, color: stan.ink },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  address: { flexShrink: 1, fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: stan.muted },
  perforation: { height: 20, flexDirection: 'row', alignItems: 'center' },
  notch: { width: 20, height: 20, borderRadius: 10, backgroundColor: SURFACE },
  notchLeft: { marginLeft: -10 },
  notchRight: { marginRight: -10 },
  dashes: { flex: 1, marginHorizontal: 6 },
  picked: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 18, fontFamily: font.semibold, fontSize: 14, lineHeight: 19, color: stan.muted },
  actions: { marginTop: 12, gap: 4, alignItems: 'stretch' },
});
