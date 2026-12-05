import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
  type SharedValue } from 'react-native-reanimated';

const ink = '#142658';
const accent = '#5141ca';
const turn = Math.PI * 2;

/** Stanley, Stan's AI, scanning with a magnifying glass. Every motion derives from one looping clock. */
function Character({ clock }: { clock: SharedValue<number> }) {
  const body = useAnimatedStyle(() => ({ transform: [{ translateY: Math.sin(clock.value * turn * 2) * 3 }] }));
  const shadow = useAnimatedStyle(() => ({ transform: [{ scaleX: 1 - Math.sin(clock.value * turn * 2) * 0.12 }] }));
  const eyes = useAnimatedStyle(() => ({ transform: [{ scaleY: clock.value > 0.9 && clock.value < 0.94 ? 0.1 : 1 }] }));
  const pupils = useAnimatedStyle(() => ({ transform: [{ translateX: Math.sin(clock.value * turn) * 2.5 }] }));
  const antenna = useAnimatedStyle(() => ({ transform: [{ scale: 1 + Math.max(0, Math.sin(clock.value * turn * 4)) * 0.3 }] }));
  const lens = useAnimatedStyle(() => ({ transform: [
    { translateX: Math.sin(clock.value * turn) * 13 },
    { translateY: Math.cos(clock.value * turn * 2) * 2 },
    { rotate: `${Math.sin(clock.value * turn) * 14}deg` },
  ] }));

  return <View style={styles.stage}>
    <Animated.View style={[styles.shadow, shadow]} />
    <Animated.View style={[styles.figure, body]}>
      <View style={styles.stem} />
      <Animated.View style={[styles.bulb, antenna]} />
      <View style={styles.head}>
        <Animated.View style={[styles.eyes, eyes]}>
          {[0, 1].map(key => <View key={key} style={styles.eye}><Animated.View style={[styles.pupil, pupils]} /></View>)}
        </Animated.View>
        <View style={styles.smile} />
      </View>
    </Animated.View>
    <Animated.View style={[styles.lens, lens]}>
      <View style={styles.glass} />
      <View style={styles.handle} />
    </Animated.View>
  </View>;
}

function Dot({ clock, index }: { clock: SharedValue<number>; index: number }) {
  const style = useAnimatedStyle(() => ({ opacity: 0.25 + Math.max(0, Math.sin(clock.value * turn * 2 - index * 0.8)) * 0.75 }));
  return <Animated.View style={[styles.dot, style]} />;
}

export function StanleyThinking({ label }: { label: string }) {
  const reduceMotion = useReducedMotion();
  const clock = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    clock.value = withRepeat(withTiming(1, { duration: 2400, easing: Easing.linear }), -1);
    return () => cancelAnimation(clock);
  }, [clock, reduceMotion]);

  return <View style={styles.row} accessible accessibilityRole="progressbar" accessibilityLiveRegion="polite"
    accessibilityLabel={`Stanley is ${label.charAt(0).toLowerCase()}${label.slice(1)}`} accessibilityState={{ busy: true }}>
    <Character clock={clock} />
    <View style={styles.bubble}>
      <View style={styles.tail} />
      <Text style={styles.label}>{label}</Text>
      {reduceMotion ? <Text style={styles.label}>…</Text>
        : <View style={styles.dots}>{[0, 1, 2].map(index => <Dot key={index} clock={clock} index={index} />)}</View>}
    </View>
  </View>;
}

/** Stanley's still face, for buttons and chat. */
export function StanleyFace() {
  return <View style={[styles.head, styles.face]} accessible={false}>
    <View style={styles.eyes}>{[0, 1].map(key => <View key={key} style={styles.eye}><View style={styles.pupil} /></View>)}</View>
    <View style={styles.smile} />
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  stage: { width: 72, height: 78, alignItems: 'center', justifyContent: 'flex-end' },
  shadow: { position: 'absolute', bottom: 0, width: 40, height: 7, borderRadius: 4, backgroundColor: '#e6e6e9' },
  figure: { alignItems: 'center', marginBottom: 9 },
  stem: { width: 2, height: 9, backgroundColor: ink, marginTop: 7 },
  bulb: { position: 'absolute', top: 0, width: 9, height: 9, borderRadius: 5, backgroundColor: '#ffb547', borderWidth: 2, borderColor: ink },
  head: { width: 50, height: 44, borderRadius: 16, backgroundColor: accent, borderWidth: 2, borderColor: ink,
    alignItems: 'center', justifyContent: 'center', gap: 4 },
  eyes: { flexDirection: 'row', gap: 8 },
  eye: { width: 12, height: 14, borderRadius: 6, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  pupil: { width: 6, height: 7, borderRadius: 3, backgroundColor: ink },
  face: { width: 44, height: 40, borderRadius: 14 },
  smile: { width: 14, height: 7, borderBottomLeftRadius: 7, borderBottomRightRadius: 7, borderWidth: 2, borderTopWidth: 0, borderColor: '#ffffff' },
  lens: { position: 'absolute', bottom: 4, right: 10, alignItems: 'center' },
  glass: { width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: ink, backgroundColor: 'rgba(189, 239, 255, 0.55)' },
  handle: { width: 4, height: 10, borderRadius: 2, backgroundColor: ink, marginTop: -2, transform: [{ rotate: '-30deg' }, { translateX: -3 }] },
  bubble: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: 16, borderCurve: 'continuous', backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e6e6e9' },
  tail: { position: 'absolute', left: -6, top: '50%', marginTop: -5, width: 10, height: 10, backgroundColor: '#ffffff',
    borderLeftWidth: 1, borderBottomWidth: 1, borderColor: '#e6e6e9', transform: [{ rotate: '45deg' }] },
  label: { color: ink, fontSize: 15, fontWeight: '600' },
  dots: { flexDirection: 'row', gap: 3, paddingTop: 4 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: accent },
});
