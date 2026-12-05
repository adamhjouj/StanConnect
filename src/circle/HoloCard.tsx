import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withSpring, withTiming,
  type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { Me } from '../../web/lib/contracts/member';
import { brandMark, brandTypeface } from '../ui/BrandLockup';
import { defaultLook, finishes, foils, parseLook, type HoloLook } from './holoLook';

// The layer recipe follows simeydotme/pokemon-cards-css: the card tilts up to 14° towards the pointer, a rainbow
// gradient larger than the card slides against the tilt and blends into what's under it, and a soft glare follows the pointer.
const maxTilt = 28;
const follow = { damping: 18, stiffness: 180, mass: 0.6 };
const swing = (to: number, duration: number) => withTiming(to, { duration, easing: Easing.inOut(Easing.sin) });

/** With nobody touching the card it sways slowly, so the foil keeps moving. Reduced Motion holds it still. */
function sway(x: SharedValue<number>, y: SharedValue<number>) {
  'worklet';
  x.set(withSequence(swing(0.2, 700), withRepeat(swing(0.8, 3200), -1, true)));
  y.set(withSequence(swing(0.38, 700), withRepeat(swing(0.62, 4300), -1, true)));
}

/** The foil's colours three times over, ending where they began, so the bands repeat without a seam. */
const band = ([first, second, ...rest]: readonly [string, string, ...string[]]): [string, string, ...string[]] =>
  [first, second, ...rest, first, second, ...rest, first, second, ...rest, first];
const key = (userId: string) => `stan-connect:holo-card:${userId}`;

/** Your profile as a holographic card. Drag across it to tilt it; pick its foil and finish underneath. */
export function HoloCard({ me }: { me: Me }) {
  const still = useReducedMotion();
  const [look, setLook] = useState<HoloLook>(defaultLook);
  const [editing, setEditing] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Where the pointer is on the card, 0 to 1 each way, and how firmly it's held.
  const x = useSharedValue(0.5);
  const y = useSharedValue(0.5);
  const held = useSharedValue(0);
  const { width, height } = size;
  const glare = width * 1.3;

  // ponytail: the look is saved on this device. Move it to the profile when other members can see the card.
  useEffect(() => {
    let live = true;
    void AsyncStorage.getItem(key(me.userId)).then(saved => { if (live) setLook(parseLook(saved)); }, () => {});
    return () => { live = false; };
  }, [me.userId]);
  const choose = (change: Partial<HoloLook>) => {
    const next = { ...look, ...change };
    setLook(next);
    void AsyncStorage.setItem(key(me.userId), JSON.stringify(next)).catch(() => {});
  };

  useEffect(() => {
    if (!still) sway(x, y);
    return () => { cancelAnimation(x); cancelAnimation(y); };
  }, [still, x, y]);

  // Sideways drags tilt the card; vertical ones still scroll the page.
  const drag = Gesture.Pan().activeOffsetX([-8, 8]).failOffsetY([-16, 16])
    .onStart(() => { held.set(withTiming(1, { duration: 180 })); })
    .onUpdate(event => {
      if (!width || !height) return;
      x.set(withSpring(Math.min(1, Math.max(0, event.x / width)), follow));
      y.set(withSpring(Math.min(1, Math.max(0, event.y / height)), follow));
    })
    .onFinalize(() => {
      held.set(withTiming(0, { duration: 500 }));
      if (still) {
        x.set(withSpring(0.5, follow));
        y.set(withSpring(0.5, follow));
      } else sway(x, y);
    });

  const tilt = useAnimatedStyle(() => ({ transform: [
    { perspective: 700 },
    { rotateY: `${(x.get() - 0.5) * maxTilt}deg` },
    { rotateX: `${(0.5 - y.get()) * maxTilt}deg` },
    { scale: 1 + held.get() * 0.02 },
  ] }));
  const foil = useAnimatedStyle(() => ({
    opacity: 0.4 + held.get() * 0.25,
    transform: [{ translateX: (0.5 - x.get()) * width * 1.6 }, { translateY: (0.5 - y.get()) * height * 1.2 }],
  }));
  // A second, fainter foil runs the other way, so the bands cross as the card turns.
  const crossFoil = useAnimatedStyle(() => ({
    opacity: 0.18 + held.get() * 0.2,
    transform: [{ translateX: (x.get() - 0.5) * width * 1.1 }, { translateY: (y.get() - 0.5) * height * 1.8 }],
  }));
  const shine = useAnimatedStyle(() => ({
    opacity: 0.3 + held.get() * 0.45,
    transform: [{ translateX: x.get() * width - glare / 2 }, { translateY: y.get() * height - glare / 2 }],
  }));

  const name = me.profile?.displayName || (me.instagramHandle ? `@${me.instagramHandle}` : 'Your card');
  const details = [me.profile?.displayName && me.instagramHandle && `@${me.instagramHandle}`, me.profile?.city].filter(Boolean).join(' · ');
  const niches = (me.profile?.nicheTags ?? []).slice(0, 3).map(tag => tag.replaceAll('_', ' ')).join(' · ');
  const colors = band(foils[look.foil].colors);

  return <View style={styles.wrap}>
    <GestureDetector gesture={drag}>
      <View accessible accessibilityRole="image" accessibilityLabel={`Your profile card. ${[name, details, niches].filter(Boolean).join('. ')}`}
        accessibilityHint="Drag sideways to tilt it" onLayout={event => setSize(event.nativeEvent.layout)}>
        <Animated.View style={[styles.card, tilt]}>
          <LinearGradient colors={finishes[look.finish].colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <View style={styles.face}>
            <View style={styles.top}>
              <Image source={brandMark} style={styles.mark} />
              <Text style={styles.kind} allowFontScaling={false}>{me.curator ? 'CURATOR' : me.circle?.city ? `${me.circle.city.toUpperCase()} CIRCLE` : 'CREATOR'}</Text>
            </View>
            <View style={styles.identity}>
              <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} allowFontScaling={false}>{name}</Text>
              {!!details && <Text style={styles.detail} numberOfLines={1} allowFontScaling={false}>{details}</Text>}
              {!!niches && <Text style={styles.niches} numberOfLines={1} allowFontScaling={false}>{niches}</Text>}
            </View>
          </View>
          <Animated.View pointerEvents="none" style={[styles.foil, foil]}>
            <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.foil, crossFoil]}>
            <LinearGradient colors={colors} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
          {glare > 0 && <Animated.View pointerEvents="none" style={[styles.glare, shine]}>
            <Svg width={glare} height={glare}>
              <Defs><RadialGradient id="holo-glare" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#fff" stopOpacity="0.7" />
                <Stop offset="0.35" stopColor="#fff" stopOpacity="0.18" />
                <Stop offset="1" stopColor="#fff" stopOpacity="0" />
              </RadialGradient></Defs>
              <Rect width={glare} height={glare} fill="url(#holo-glare)" />
            </Svg>
          </Animated.View>}
        </Animated.View>
      </View>
    </GestureDetector>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: editing }} onPress={() => setEditing(value => !value)}
      style={({ pressed }) => [styles.edit, pressed && styles.pressed]}>
      <Text style={styles.editText}>{editing ? 'Done' : 'Customize card'}</Text>
    </Pressable>
    {editing && <View style={styles.options}>
      <Swatches label="Foil" options={foils} selected={look.foil} onSelect={value => choose({ foil: value })} />
      <Swatches label="Finish" options={finishes} selected={look.finish} onSelect={value => choose({ finish: value })} />
    </View>}
  </View>;
}

function Swatches<T extends string>({ label, options, selected, onSelect }: {
  label: string; options: Record<T, { label: string; colors: readonly string[] }>; selected: T; onSelect: (value: T) => void;
}) {
  return <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={label}>
    <Text style={styles.rowLabel}>{label}</Text>
    {(Object.keys(options) as T[]).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityLabel={options[value].label}
      accessibilityState={{ selected: value === selected }} onPress={() => onSelect(value)}
      style={({ pressed }) => [styles.swatch, value === selected && styles.swatchSelected, pressed && styles.pressed]}>
      <LinearGradient colors={options[value].colors as [string, string, ...string[]]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.swatchFill} />
    </Pressable>)}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  // A bank card's proportions.
  card: { aspectRatio: 1.586, borderRadius: 20, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255, 255, 255, 0.35)',
    boxShadow: '0 10px 24px rgba(20, 38, 88, 0.28)' },
  face: { flex: 1, padding: 18, justifyContent: 'space-between' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mark: { width: 34, height: 34 },
  kind: { color: 'rgba(255, 255, 255, 0.8)', fontSize: 11, fontWeight: '700', letterSpacing: 1.4 },
  identity: { gap: 3 },
  name: { ...brandTypeface, color: '#fff', fontSize: 28, letterSpacing: -0.7 },
  detail: { color: 'rgba(255, 255, 255, 0.85)', fontSize: 14, fontWeight: '600' },
  niches: { color: 'rgba(255, 255, 255, 0.65)', fontSize: 12, textTransform: 'capitalize' },
  // Three times the card each way, so it can slide without showing an edge. Screen lets the foil light the stock without dimming the type.
  foil: { position: 'absolute', top: '-100%', left: '-100%', width: '300%', height: '300%', mixBlendMode: 'screen' },
  glare: { position: 'absolute', top: 0, left: 0 },
  edit: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },
  editText: { color: '#5141ca', fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.6 },
  options: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowLabel: { width: 52, color: '#625d72', fontSize: 14, fontWeight: '600' },
  swatch: { width: 44, height: 44, borderRadius: 22, padding: 3, borderWidth: 2, borderColor: 'transparent' },
  swatchSelected: { borderColor: '#5141ca' },
  swatchFill: { flex: 1, borderRadius: 19 },
});
