import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
  type SharedValue } from 'react-native-reanimated';
import { Check, Sparkle } from '../ui/glyphs';
import { landInAfter } from '../ui/nativeMotion';
import { emphasise } from '../ui/StanKit';
import { StanleyMood } from '../ui/StanleyMood';
import { brand, font, palette, stan, type } from '../ui/theme';

type Step = { label: string; state: 'done' | 'active' | 'next' };

/**
 * A group Stanley is still setting up, which is how every group starts: joining is instant and its videos come after.
 * Stanley works his phone inside a ring of sparkles, the steps tick over as the group fills, and it says the page fills
 * in by itself, because it does: the feed is read again every few seconds while any group is setting up.
 */
export function GroupSettingUp({ handle, stage }: { handle: string; stage: 'videos' | 'watching' }) {
  const still = useReducedMotion();
  const clock = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    clock.set(withRepeat(withTiming(1, { duration: 6000, easing: Easing.linear }), -1));
    return () => cancelAnimation(clock);
  }, [clock, still]);
  const orbit = useAnimatedStyle(() => ({ transform: [{ rotate: `${clock.get() * 360}deg` }] }));

  const steps: Step[] = [
    { label: `Joined @${handle}’s group`, state: 'done' },
    { label: `Pulling @${handle}’s latest videos`, state: stage === 'videos' ? 'active' : 'done' },
    { label: 'Watching each video and writing what it’s about', state: stage === 'videos' ? 'next' : 'active' },
  ];
  const now = steps.find(step => step.state === 'active');

  return <View style={styles.card} accessible accessibilityRole="progressbar" accessibilityState={{ busy: true }}
    accessibilityLiveRegion="polite"
    accessibilityLabel={`Stanley is setting up this group. ${now?.label ?? ''}. It fills in by itself.`}>
    <View style={styles.stage}>
      <LinearGradient colors={[brand[100], stan.surface]} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={styles.glow} />
      <Animated.View style={[styles.orbit, orbit]} pointerEvents="none">
        <Sparkle size={18} color={palette.gold} weight="fill" style={styles.sparkleTop} aria-hidden />
        <Sparkle size={13} color={stan.accent} weight="fill" style={styles.sparkleLeft} aria-hidden />
        <Sparkle size={15} color={palette.mint} weight="fill" style={styles.sparkleRight} aria-hidden />
      </Animated.View>
      <StanleyMood mood="scrolling" size={104} />
    </View>
    <Text style={[type.section, styles.title]}>{emphasise('Stanley is *setting up* this group')}</Text>
    <View style={styles.steps}>
      {steps.map(step => <StepRow key={step.label} step={step} clock={clock} still={still} />)}
    </View>
    <Text style={styles.note}>It fills in by itself. You can close this and come back.</Text>
  </View>;
}

function StepRow({ step, clock, still }: { step: Step; clock: SharedValue<number>; still: boolean }) {
  const pulse = useAnimatedStyle(() => ({
    opacity: still ? 1 : 0.35 + 0.65 * Math.abs(Math.sin(clock.get() * Math.PI * 6)),
  }));
  return <View style={styles.step}>
    <View style={[styles.mark, step.state === 'done' && styles.markDone, step.state === 'next' && styles.markNext]}>
      {step.state === 'done' && <Check size={13} color={palette.mintDark} weight="bold" aria-hidden />}
      {step.state === 'active' && <Animated.View style={[styles.dot, pulse]} />}
    </View>
    <Text style={[styles.stepText, step.state === 'active' && styles.stepActive, step.state === 'next' && styles.stepNext]}>
      {step.label}
    </Text>
  </View>;
}

/**
 * Lands a group's videos in when they arrive while its sheet is open, so the setup card hands over to them rather than
 * blinking out. Videos that were already there when the sheet opened just show.
 */
export function Arriving({ waiting, children }: { waiting: boolean; children: ReactNode }) {
  const [waited, setWaited] = useState(waiting);
  if (waiting && !waited) setWaited(true);
  if (waiting) return null;
  return waited ? <Animated.View entering={landInAfter(80)}>{children}</Animated.View> : <>{children}</>;
}

const STAGE = 150;
const styles = StyleSheet.create({
  card: { alignItems: 'center', gap: 10, paddingTop: 8, paddingBottom: 20, paddingHorizontal: 20, marginBottom: 12,
    borderRadius: 28, borderCurve: 'continuous', backgroundColor: stan.surface, borderWidth: 1.5, borderColor: stan.tintLine },
  stage: { width: STAGE, height: STAGE, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 6 },
  glow: { position: 'absolute', top: 10, left: 10, right: 10, bottom: 10, borderRadius: STAGE / 2 },
  orbit: { ...StyleSheet.absoluteFill },
  sparkleTop: { position: 'absolute', top: 4, left: STAGE / 2 - 9 },
  sparkleLeft: { position: 'absolute', bottom: 30, left: 6 },
  sparkleRight: { position: 'absolute', bottom: 22, right: 8 },
  title: { textAlign: 'center' },
  steps: { alignSelf: 'stretch', gap: 10, paddingTop: 4 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mark: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.tint },
  markDone: { backgroundColor: palette.mintLight },
  markNext: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: stan.line },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: stan.accent },
  stepText: { flex: 1, fontSize: 15, fontFamily: font.medium, color: stan.muted },
  stepActive: { color: stan.ink, fontFamily: font.semibold },
  stepNext: { color: stan.faint },
  note: { paddingTop: 4, fontSize: 13, fontFamily: font.medium, color: stan.muted, textAlign: 'center' },
});
