import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, {
  interpolate, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { easeOut } from '../ui/nativeMotion';
import { palette } from '../ui/theme';

// What has already counted or grown this session. A number counts up the first time it is seen, not on every visit.
const seen = new Set<string>();

/** Marks `id` seen and says whether this is the first time, once per mount. Reduce Motion counts everything as seen. */
export function useFirstSight(id: string) {
  const reduce = useReducedMotion();
  const [first] = useState(() => !reduce && !seen.has(id));
  useEffect(() => { seen.add(id); }, [id]);
  return first;
}

/**
 * A number that counts up to its value the first time it's seen in a session, then just shows it.
 * Later changes jump straight to the new value.
 */
export function CountUp({ id, value, style, format = String, duration = 900 }: {
  id: string; value: number; style?: StyleProp<TextStyle>; format?: (value: number) => string; duration?: number;
}) {
  const first = useFirstSight(id);
  const [progress, setProgress] = useState(first ? 0 : 1);
  useEffect(() => {
    if (!first) return;
    let start: number | undefined;
    let frame = requestAnimationFrame(function tick(now) {
      start ??= now;
      const next = Math.min(1, (now - start) / duration);
      setProgress(next);
      if (next < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [duration, first]);
  const eased = 1 - (1 - progress) ** 3;
  // Read out the real value, never the one passing by.
  return <Text style={style} accessibilityLabel={format(value)}>{format(Math.round(value * eased))}</Text>;
}

/** A bar that grows to `fraction` the first time it's seen, from the left, on the UI thread. */
export function GrowBar({ id, fraction, color, track = palette.silverLight, height = 8, delay = 0, style }: {
  id: string; fraction: number; color: string; track?: string; height?: number; delay?: number; style?: StyleProp<ViewStyle>;
}) {
  const first = useFirstSight(id);
  const width = useSharedValue(first ? 0 : fraction);
  useEffect(() => {
    width.value = withDelay(first ? delay : 0, withTiming(fraction, { duration: 900, easing: easeOut, reduceMotion: ReduceMotion.System }));
  }, [delay, first, fraction, width]);
  const fill = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, width.value)) * 100}%` }));
  return <View style={[{ height, borderRadius: height / 2, backgroundColor: track }, styles.track, style]}>
    <Animated.View style={[{ height, borderRadius: height / 2, backgroundColor: color }, fill]} />
  </View>;
}

const moods = {
  idle: require('../../assets/stanley/idle.gif'),
  waving: require('../../assets/stanley/waving.gif'),
  sleeping: require('../../assets/stanley/sleeping.gif'),
  scrolling: require('../../assets/stanley/scrolling-phone.gif'),
};
const still = require('../../assets/stanley-character.webp');
export type StanleyMoodName = keyof typeof moods;

/**
 * Stanley in a mood, from his own animations: idle while there's nothing to do, waving hello or well done,
 * sleeping when a page is empty, scrolling his phone while he looks something up. Reduce Motion shows him still.
 */
export function StanleyMood({ mood, size = 96 }: { mood: StanleyMoodName; size?: number }) {
  const reduce = useReducedMotion();
  return <Image source={reduce ? still : moods[mood]} accessible={false} resizeMode="contain"
    style={{ width: size, height: Math.round(size * 316 / 279) }} />;
}

// Stan's celebration colours: the positive mint, yellow, iris, sky and orange.
const burstColors = [palette.mint, palette.gold, palette.iris500, palette.sky, palette.flame];
// Fixed, not random, so a burst looks the same each time.
const bits = Array.from({ length: 22 }, (_, index) => ({
  angle: (index / 22) * Math.PI * 2 + (index % 4) * 0.11,
  distance: 70 + ((index * 41) % 70),
  size: 5 + ((index * 3) % 6),
  color: burstColors[index % burstColors.length],
  square: index % 3 === 0,
}));

/**
 * A burst of Stan-coloured bits from the middle of its parent, for a rare moment that deserves it: a group joined,
 * a new rank, a meetup set. It fires each time `trigger` rises, never when it falls. Reduce Motion skips it.
 */
export function Burst({ trigger }: { trigger: number }) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  const fired = useRef(0);
  useEffect(() => {
    if (trigger <= fired.current) {
      fired.current = trigger;
      return;
    }
    fired.current = trigger;
    if (reduce) return;
    t.value = 0;
    t.value = withTiming(1, { duration: 1100, easing: easeOut });
  }, [reduce, t, trigger]);
  if (reduce) return null;
  return <View pointerEvents="none" style={styles.burst}>
    {bits.map(bit => <Bit key={bit.angle} t={t} {...bit} />)}
  </View>;
}

function Bit({ t, angle, distance, size, color, square }: { t: SharedValue<number> } & typeof bits[number]) {
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.05, 0.7, 1], [0, 1, 1, 0]),
    transform: [
      { translateX: Math.cos(angle) * distance * t.value },
      // A little gravity: the bits fall as they fly.
      { translateY: Math.sin(angle) * distance * t.value + 40 * t.value * t.value },
      { rotate: `${t.value * 320}deg` },
      { scale: interpolate(t.value, [0, 0.15, 1], [0.2, 1, 0.7]) },
    ],
  }));
  return <Animated.View style={[styles.bit, { width: size, height: square ? size : size * 0.5, borderRadius: square ? 1.5 : size,
    marginLeft: -size / 2, marginTop: -size / 2, backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  track: { overflow: 'hidden' },
  burst: { position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, zIndex: 10 },
  bit: { position: 'absolute' },
});
