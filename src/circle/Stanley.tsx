import { font, stan } from '../ui/theme';
import { StanleyMood } from '../ui/StanleyMood';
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

/**
 * Stanley at work: he scrolls his phone while the dots count. `compact` is one line, his face and the label, for a row
 * that already has a photo and a name in it.
 */
export function StanleyThinking({ label, compact = false }: { label: string; compact?: boolean }) {
  const reduceMotion = useReducedMotion();
  const clock = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    clock.value = withRepeat(withTiming(1, { duration: 2400, easing: Easing.linear }), -1);
    return () => cancelAnimation(clock);
  }, [clock, reduceMotion]);

  const dots = reduceMotion ? <Text style={compact ? styles.compactLabel : styles.label}>…</Text>
    : <View style={styles.dots}>{[0, 1, 2].map(index => <Dot key={index} clock={clock} index={index} />)}</View>;
  return <View style={compact ? styles.compact : styles.row} accessible accessibilityRole="progressbar" accessibilityLiveRegion="polite"
    accessibilityLabel={`Stanley is ${label.charAt(0).toLowerCase()}${label.slice(1)}`} accessibilityState={{ busy: true }}>
    {compact ? <>
      <StanleyFace size={20} />
      <Text style={styles.compactLabel} numberOfLines={1}>{label}</Text>
      {dots}
    </> : <>
      {/* Stanley on his phone, looking it up. Reduce Motion stills him. */}
      <StanleyMood mood="scrolling" size={50} />
      <View style={styles.bubble}>
        <Text style={styles.label}>{label}</Text>
        {dots}
      </View>
    </>}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  face: { overflow: 'hidden', backgroundColor: stan.tint },
  bubble: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: 18, borderBottomLeftRadius: 6, borderCurve: 'continuous', backgroundColor: stan.tint },
  // It shrinks, so a long label wraps inside the bubble and the dots stay beside it.
  label: { flexShrink: 1, color: stan.ink, fontSize: 15, fontFamily: font.semibold },
  compact: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  compactLabel: { flexShrink: 1, color: stan.muted, fontSize: 14, fontFamily: font.medium },
  dots: { flexDirection: 'row', gap: 3, paddingTop: 4 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: stan.accent },
});
