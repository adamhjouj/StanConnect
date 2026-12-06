import { stan } from '../ui/theme';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
  type SharedValue } from 'react-native-reanimated';
import { Heart } from '../ui/icons';

const ink = stan.ink;
const accent = stan.accent;
const turn = Math.PI * 2;

/** Connectly, the lookout who spots creators you'd click with. A radar ping and scanning eyes run off one looping clock. */
function Character({ clock }: { clock: SharedValue<number> }) {
  const body = useAnimatedStyle(() => ({ transform: [{ translateY: Math.sin(clock.value * turn * 2) * 2.5 }] }));
  const ping = useAnimatedStyle(() => ({ opacity: 0.45 * (1 - clock.value), transform: [{ scale: 0.85 + clock.value * 0.75 }] }));
  const eyes = useAnimatedStyle(() => ({ transform: [{ scaleY: clock.value > 0.46 && clock.value < 0.5 ? 0.1 : 1 }] }));
  const pupils = useAnimatedStyle(() => ({ transform: [{ translateX: Math.sin(clock.value * turn) * 3 }] }));
  const heart = useAnimatedStyle(() => ({ transform: [{ scale: 1 + Math.max(0, Math.sin(clock.value * turn * 3)) * 0.18 }] }));

  return <View style={styles.stage}>
    <Animated.View style={[styles.ping, ping]} />
    <Animated.View style={[styles.body, body]}>
      <Animated.View style={[styles.eyes, eyes]}>
        {[0, 1].map(key => <View key={key} style={styles.eye}><Animated.View style={[styles.pupil, pupils]} /></View>)}
      </Animated.View>
      <Animated.View style={heart}><Heart size={13} color="#ffffff" fill="#ffffff" aria-hidden /></Animated.View>
    </Animated.View>
  </View>;
}

export function ConnectlySays({ message, active = true }: { message: string; active?: boolean }) {
  const reduceMotion = useReducedMotion();
  const clock = useSharedValue(0);
  useEffect(() => {
    // The loop rests while its tab is out of sight.
    if (reduceMotion || !active) return;
    clock.value = withRepeat(withTiming(1, { duration: 2800, easing: Easing.linear }), -1);
    // Back to the start, or the next run would only repeat from where this one stopped.
    return () => { cancelAnimation(clock); clock.value = 0; };
  }, [active, clock, reduceMotion]);

  return <View style={styles.row} accessible accessibilityLiveRegion="polite" accessibilityLabel={`Connectly: ${message}`}>
    <Character clock={clock} />
    <View style={styles.bubble}>
      <View style={styles.tail} />
      <Text style={styles.name}>Connectly</Text>
      <Text style={styles.message}>{message}</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 6 },
  stage: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  ping: { position: 'absolute', width: 60, height: 60, borderRadius: 30, borderWidth: 2, borderColor: accent },
  body: { width: 54, height: 54, borderRadius: 27, backgroundColor: accent, borderWidth: 2, borderColor: ink,
    alignItems: 'center', justifyContent: 'center', gap: 3 },
  eyes: { flexDirection: 'row', gap: 7 },
  eye: { width: 13, height: 13, borderRadius: 7, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  pupil: { width: 6, height: 6, borderRadius: 3, backgroundColor: ink },
  bubble: { flexShrink: 1, gap: 2, paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: 16, borderCurve: 'continuous', backgroundColor: stan.tint, borderWidth: StyleSheet.hairlineWidth, borderColor: stan.tintLine },
  tail: { position: 'absolute', left: -6, top: '50%', marginTop: -5, width: 10, height: 10, backgroundColor: stan.tint,
    borderLeftWidth: 1, borderBottomWidth: 1, borderColor: stan.tintLine, transform: [{ rotate: '45deg' }] },
  name: { color: accent, fontSize: 13, fontWeight: '700' },
  message: { color: ink, fontSize: 15, fontWeight: '500' },
});
