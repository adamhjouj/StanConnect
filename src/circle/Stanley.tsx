import { stan } from '../ui/theme';
import { useEffect } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
  type SharedValue } from 'react-native-reanimated';

const turn = Math.PI * 2;
// The 3D render from getstanley.ai, the same Stanley the join screen shows. His dome is centred at (520, 420) of 1040 x 1077, 620 across.
const render = require('../../assets/stanley-character.webp');

/** Stanley's face: the dome of the real render, cropped to a circle. */
export function StanleyFace({ size = 40 }: { size?: number }) {
  const scale = size / 620;
  return <View style={[styles.face, { width: size, height: size, borderRadius: size / 2 }]} accessible={false}>
    <Image source={render} style={{ position: 'absolute', width: 1040 * scale, height: 1077 * scale,
      left: size / 2 - 520 * scale, top: size / 2 - 420 * scale }} />
  </View>;
}

function Dot({ clock, index }: { clock: SharedValue<number>; index: number }) {
  const style = useAnimatedStyle(() => ({ opacity: 0.25 + Math.max(0, Math.sin(clock.value * turn * 2 - index * 0.8)) * 0.75 }));
  return <Animated.View style={[styles.dot, style]} />;
}

/** Stanley at work: he floats while the dots count. Both run off one looping clock. */
export function StanleyThinking({ label }: { label: string }) {
  const reduceMotion = useReducedMotion();
  const clock = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    clock.value = withRepeat(withTiming(1, { duration: 2400, easing: Easing.linear }), -1);
    return () => cancelAnimation(clock);
  }, [clock, reduceMotion]);
  const float = useAnimatedStyle(() => ({ transform: [{ translateY: Math.sin(clock.value * turn) * 3 }] }));

  return <View style={styles.row} accessible accessibilityRole="progressbar" accessibilityLiveRegion="polite"
    accessibilityLabel={`Stanley is ${label.charAt(0).toLowerCase()}${label.slice(1)}`} accessibilityState={{ busy: true }}>
    <Animated.View style={float}><StanleyFace size={48} /></Animated.View>
    <View style={styles.bubble}>
      <Text style={styles.label}>{label}</Text>
      {reduceMotion ? <Text style={styles.label}>…</Text>
        : <View style={styles.dots}>{[0, 1, 2].map(index => <Dot key={index} clock={clock} index={index} />)}</View>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  face: { overflow: 'hidden', backgroundColor: stan.tint },
  bubble: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: 18, borderBottomLeftRadius: 6, borderCurve: 'continuous', backgroundColor: stan.tint },
  label: { color: stan.ink, fontSize: 15, fontWeight: '600' },
  dots: { flexDirection: 'row', gap: 3, paddingTop: 4 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: stan.accent },
});
