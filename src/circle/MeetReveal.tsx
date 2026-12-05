import AsyncStorage from '@react-native-async-storage/async-storage';
import { Typography } from 'heroui-native/text';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Modal, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming, type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import type { MeetPlace } from '../../web/lib/contracts/meet';
import { brandTypeface } from '../ui/BrandLockup';

const STAR = 'M12 1C12.8 7.5 16.5 11.2 23 12C16.5 12.8 12.8 16.5 12 23C11.2 16.5 7.5 12.8 1 12C7.5 11.2 11.2 7.5 12 1Z';
const motion = { reduceMotion: ReduceMotion.System };
const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
const INK = '#110d24';
const GLOW = 560;
const LILAC = '#c9c1ff';
const colors = ['#ffffff', LILAC, '#8b7cf6', '#ff7aa8'];
// Fixed, not random, so the burst looks the same on every device.
const sparks = Array.from({ length: 16 }, (_, index) => ({
  angle: (index / 16) * Math.PI * 2 + (index % 3) * 0.17,
  distance: 110 + ((index * 37) % 90),
  size: 8 + ((index * 7) % 12),
  color: colors[index % colors.length],
  spin: index % 2 ? 140 : -140,
}));
const serif = Platform.select({
  web: { fontFamily: 'Instrument Serif', fontStyle: 'italic' as const },
  default: { fontFamily: 'InstrumentSerif_400Regular_Italic' },
});

/** The moment two people heart the same spot: plays once per match and spot on this device. */
export function MeetReveal({ id, partner, place }: { id: string; partner: string; place: MeetPlace }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const key = `meet-reveal:${id}:${place.name}`;
    let live = true;
    AsyncStorage.getItem(key).then(seen => {
      if (!live || seen) return;
      setOpen(true);
      return AsyncStorage.setItem(key, '1');
    }).catch(() => {});
    return () => { live = false; };
  }, [id, place.name]);
  if (!open) return null;
  return <Modal transparent visible statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={() => setOpen(false)}>
    <Reveal partner={partner} place={place} onClose={() => setOpen(false)} />
  </Modal>;
}

function Reveal({ partner, place, onClose }: { partner: string; place: MeetPlace; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const fade = useSharedValue(0);
  const meet = useSharedValue(0);
  const burst = useSharedValue(0);
  const text = useSharedValue(0);

  useEffect(() => {
    fade.value = withTiming(1, { duration: 260, ...motion });
    // Your spark and theirs speed into each other, then the collision lights up the spot.
    meet.value = withDelay(150, withTiming(1, { duration: 650, easing: Easing.bezier(0.55, 0, 0.75, 0.2), ...motion }));
    burst.value = withDelay(800, withTiming(1, { duration: 1300, easing: easeOut, ...motion }));
    text.value = withDelay(850, withTiming(1, { duration: 1200, ...motion }));
  }, [burst, fade, meet, text]);

  const backdrop = useAnimatedStyle(() => ({ opacity: fade.value }));
  const glow = useAnimatedStyle(() => ({
    opacity: interpolate(burst.value, [0, 0.25, 1], [0, 1, 0.8]),
    transform: [{ scale: interpolate(burst.value, [0, 1], [0.3, 1]) }],
  }));
  const ring = useAnimatedStyle(() => ({
    opacity: interpolate(burst.value, [0, 0.04, 0.55], [0, 0.9, 0], 'clamp'),
    transform: [{ scale: interpolate(burst.value, [0, 1], [0.2, 5]) }],
  }));
  const core = useAnimatedStyle(() => ({
    opacity: interpolate(burst.value, [0, 0.03, 0.35], [0, 1, 0], 'clamp'),
    transform: [{ scale: interpolate(burst.value, [0, 0.08, 0.35], [0.2, 1.8, 0.4], 'clamp') }],
  }));
  const travel = width * 0.55;
  const left = useAnimatedStyle(() => ({
    opacity: burst.value > 0 ? 0 : interpolate(meet.value, [0, 0.04], [0, 1], 'clamp'),
    transform: [{ translateX: -travel * (1 - meet.value) }, { rotate: `${meet.value * 360}deg` }, { scale: 0.6 + meet.value * 0.6 }],
  }));
  const right = useAnimatedStyle(() => ({
    opacity: burst.value > 0 ? 0 : interpolate(meet.value, [0, 0.04], [0, 1], 'clamp'),
    transform: [{ translateX: travel * (1 - meet.value) }, { rotate: `${-meet.value * 360}deg` }, { scale: 0.6 + meet.value * 0.6 }],
  }));
  const titleSize = Math.min(88, width / 4.4);

  return <View style={styles.screen} accessibilityViewIsModal>
    <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
    </Animated.View>
    <View style={styles.content} pointerEvents="box-none">
      <Rise progress={text} at={0.14}><Text style={styles.set}>It’s set.</Text></Rise>
      <Rise progress={text} at={0.2}>
        <Typography style={styles.lead}>The meetup is at</Typography>
      </Rise>
      <View style={styles.stage} pointerEvents="none">
        <View style={styles.anchor}>
          <Animated.View style={[styles.point, centered(GLOW), glow]}>
            <Svg width={GLOW} height={GLOW}>
              <Defs>
                <RadialGradient id="meet-glow" cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor="#8b7cff" stopOpacity={0.7} />
                  <Stop offset="0.4" stopColor="#5141ca" stopOpacity={0.32} />
                  <Stop offset="1" stopColor="#5141ca" stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle cx={GLOW / 2} cy={GLOW / 2} r={GLOW / 2} fill="url(#meet-glow)" />
            </Svg>
          </Animated.View>
          <Animated.View style={[styles.ring, centered(80), ring]} />
          <Animated.View style={[styles.core, centered(44), core]} />
          {sparks.map(spark => <Spark key={spark.angle} burst={burst} {...spark} />)}
          {twinkles.map(([x, y, size, delay]) => <Twinkle key={`${x},${y}`} x={x * width} y={y} size={size} delay={delay} />)}
          <Animated.View style={[centered(28), styles.point, left]}><Star size={28} color="#fff" /></Animated.View>
          <Animated.View style={[centered(28), styles.point, right]}><Star size={28} color={LILAC} /></Animated.View>
        </View>
        <Rise progress={text} at={0} grow>
          <Text accessibilityRole="header" style={[styles.title, serif, { fontSize: titleSize, lineHeight: titleSize * 1.1 }]}>
            {place.name}
          </Text>
        </Rise>
      </View>
      {place.address ? <Rise progress={text} at={0.32}>
        <Typography style={styles.address}>{place.address}</Typography>
      </Rise> : null}
      <Rise progress={text} at={0.4}>
        <Typography type="body-sm" style={styles.picked}>You and {partner} both picked it.</Typography>
      </Rise>
      <Rise progress={text} at={0.55}>
        <View style={styles.actions}>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(place.mapsUrl)}
            style={({ pressed }) => [styles.maps, pressed && styles.pressed]}>
            <Text style={styles.mapsText}>Open in Maps</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.done, pressed && styles.pressed]}>
            <Typography weight="semibold" style={styles.doneText}>Done</Typography>
          </Pressable>
        </View>
      </Rise>
    </View>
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

function Star({ size, color }: { size: number; color: string }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={STAR} fill={color} /></Svg>;
}

function Spark({ burst, angle, distance, size, color, spin }: { burst: SharedValue<number> } & typeof sparks[number]) {
  const style = useAnimatedStyle(() => {
    const t = burst.value;
    return {
      opacity: interpolate(t, [0, 0.12, 0.7, 1], [0, 1, 0.9, 0]),
      transform: [
        { translateX: Math.cos(angle) * distance * t },
        { translateY: Math.sin(angle) * distance * t },
        { rotate: `${spin * t}deg` },
        { scale: interpolate(t, [0, 0.2, 1], [0.3, 1.2, 0.6]) },
      ],
    };
  });
  return <Animated.View style={[styles.point, centered(size), style]}><Star size={size} color={color} /></Animated.View>;
}

// [x as a share of screen width, y in points, size, delay in ms]: the stars that keep glinting around the name.
const twinkles = [[-0.36, -44, 14, 1500], [0.37, -30, 18, 1800], [-0.3, 52, 11, 2100], [0.31, 58, 12, 1650]] as const;

function Twinkle({ x, y, size, delay }: { x: number; y: number; size: number; delay: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(delay, withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.sin), ...motion }), -1, true, undefined, ReduceMotion.System));
  }, [delay, t]);
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 1], [0, 0.95]),
    transform: [{ translateX: x }, { translateY: y }, { scale: interpolate(t.value, [0, 1], [0.5, 1.1]) }, { rotate: `${t.value * 45}deg` }],
  }));
  return <Animated.View style={[styles.point, centered(size), style]}><Star size={size} color={LILAC} /></Animated.View>;
}

const centered = (size: number) => ({ width: size, height: size, left: -size / 2, top: -size / 2, borderRadius: size / 2 });

const styles = StyleSheet.create({
  screen: { flex: 1 },
  backdrop: { backgroundColor: INK },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 8 },
  set: { ...brandTypeface, fontSize: 22, letterSpacing: -0.4, color: LILAC, textAlign: 'center' },
  lead: { fontSize: 17, color: 'rgba(255,255,255,0.72)', textAlign: 'center' },
  stage: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', minHeight: 150, zIndex: 0 },
  above: { zIndex: 1 },
  anchor: { position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 },
  point: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 2, borderColor: '#fff' },
  core: { position: 'absolute', backgroundColor: '#fff' },
  title: { color: '#fff', letterSpacing: -1.5, textAlign: 'center', paddingHorizontal: 8 },
  address: { color: 'rgba(255,255,255,0.82)', fontSize: 16, textAlign: 'center', maxWidth: 300 },
  picked: { color: 'rgba(255,255,255,0.5)', textAlign: 'center' },
  actions: { marginTop: 28, alignItems: 'center', gap: 6 },
  maps: { minHeight: 52, paddingHorizontal: 30, borderRadius: 26, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  mapsText: { ...brandTypeface, fontSize: 16, color: '#191635' },
  done: { minHeight: 44, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center' },
  doneText: { color: 'rgba(255,255,255,0.7)' },
  pressed: { opacity: 0.75, transform: [{ scale: 0.97 }] },
});
