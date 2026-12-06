import { font, stan } from '../ui/theme';
import { LinearGradient } from 'expo-linear-gradient';
import { Button } from 'heroui-native/button';
import { Spinner } from 'heroui-native/spinner';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useRuntime } from '../circle/runtime';
import { LandingBrandLockup, brandTypeface } from '../ui/BrandLockup';
import { buttonFeedback, easeOut } from '../ui/nativeMotion';
import { useErrorToast } from '../ui/toast';
import { ConnectionGlobe } from './ConnectionGlobe';
import { GlobeGlow } from '../ui/GlobeGlow';

const AnimatedPath = Animated.createAnimatedComponent(Path);

// Welcome mounts again each time the email sheet opens or closes. The underline draws once, on first sight.
let underlineDrawn = false;

function InspireUnderline({ width }: { width: number }) {
  const reduceMotion = useReducedMotion();
  const [draw] = useState(() => !reduceMotion && !underlineDrawn);
  const progress = useSharedValue(draw ? 0 : 1);
  // Slightly longer than the curve, so the rounded cap starts fully off the page.
  const length = width + 12;
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.value) }));

  useEffect(() => {
    if (!draw) return;
    underlineDrawn = true;
    progress.value = withDelay(300, withTiming(1, { duration: 850, easing: easeOut }));
    return () => cancelAnimation(progress);
  }, [draw, progress]);

  return <Svg width={width + 8} height={10} viewBox={`0 0 ${width + 8} 10`} style={styles.underline} aria-hidden>
    <AnimatedPath d={`M2 7.5C${width * 0.3} 4 ${width * 0.7} 3.5 ${width + 6} 5`}
      fill="none" stroke={stan.accent} strokeWidth={2.25} strokeLinecap="round"
      strokeDasharray={[length, length]} animatedProps={animatedProps} />
  </Svg>;
}

// Only people who are signed out see Welcome. CircleScreen sends everyone else to their account.
export function Welcome() {
  const { facebook, instagram, startFacebookFor, startDemo, navigate } = useRuntime();
  const { width } = useWindowDimensions();
  // The globe takes whatever height is left so the page never needs to scroll.
  const [globeSpace, setGlobeSpace] = useState(0);
  // The underline is drawn to the measured width of the words it sits under.
  const [popWidth, setPopWidth] = useState(0);
  const contentWidth = width - 48;
  // The globe's canvas has empty corners, so it may run into the side margins.
  const globeSize = Math.floor(Math.min(420, globeSpace, width));
  const titleSize = Math.min(53, contentWidth / 6.6);
  const tagSize = Math.min(17, contentWidth / 20);
  const line = { fontSize: tagSize, lineHeight: Math.round(tagSize * 1.6) };
  const busy = facebook.phase === 'starting' || facebook.phase === 'complete';
  useErrorToast(facebook.phase === 'error' ? facebook.message : instagram.phase === 'error' ? instagram.message : null);

  return <View style={styles.page}>
    <View style={styles.header}>
      <LandingBrandLockup />
    </View>

    <View style={styles.hero}>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={[styles.title, { fontSize: titleSize, lineHeight: titleSize * 1.03 }]}>
          Meet your{'\n'}<Text style={styles.titleAccent}>Creator Twin.</Text>
        </Text>
        <View accessible accessibilityRole="text" style={styles.tagline}
          accessibilityLabel="Find new creator friends through the creators that inspire you both.">
          <View style={styles.tagRow}>
            <Text style={[styles.tagSoft, line]}>Find</Text>
            <View style={styles.marker}>
              <Text style={[styles.markerText, { fontSize: tagSize, lineHeight: Math.round(tagSize * 1.4) }]}>new creator friends</Text>
            </View>
          </View>
          <Text style={[styles.tagSoft, line]}>through the creators that          </Text>
          <View style={styles.pop} onLayout={({ nativeEvent: { layout } }) => setPopWidth(Math.round(layout.width))}>
            <Text style={[styles.tagPop, line]}>inspire you both.</Text>
            {popWidth > 0 && <InspireUnderline width={popWidth} />}
          </View>
        </View>
      </View>

      <View style={styles.globeSpace} onLayout={({ nativeEvent: { layout } }) => setGlobeSpace(layout.height)}>
        {globeSize > 0 && <View style={{ width: globeSize, height: globeSize }}>
          <View style={styles.glow}><GlobeGlow strength={1.2} /></View>
          <ConnectionGlobe size={globeSize} />
        </View>}
      </View>
    </View>

    <View style={styles.actions}>
      <FacebookButton shimmer busy={busy} onPress={() => startFacebookFor()} />
      <Button variant="ghost" className="h-auto min-h-11 py-2" animation={buttonFeedback} onPress={() => navigate('/sign-in')}
        onLongPress={startDemo} delayLongPress={2000}>
        <Button.Label className="shrink text-center text-accent">Sign in with email</Button.Label>
      </Button>
    </View>
  </View>;
}

/** Continue with Facebook, in Facebook's blue. Instagram is connected afterwards, in onboarding. */
function FacebookButton({ busy, shimmer, onPress }: { busy: boolean; shimmer: boolean; onPress: () => void }) {
  return <Button size="lg" className="h-auto min-h-14 overflow-hidden py-2" style={styles.facebookButton} isDisabled={busy}
    animation={{ ...buttonFeedback, highlight: { backgroundColor: { value: '#003f99' }, opacity: { value: [0, 0.2] } } }}
    background={shimmer && !busy ? <Shimmer /> : undefined}
    accessibilityState={{ busy, disabled: busy }}
    accessibilityLabel={busy ? 'Opening Facebook' : 'Continue with Facebook'} onPress={onPress}>
    {busy ? <Spinner color="white" size="sm" /> : <FacebookMark />}
    <Button.Label className="shrink text-center">{busy ? 'Opening Facebook…' : 'Continue with Facebook'}</Button.Label>
  </Button>;
}

// Facebook's mark: a white disc with the f cut out of it, so the button's blue shows through.
function FacebookMark() {
  return <Svg width={22} height={22} viewBox="0 0 24 24" aria-hidden>
    <Path fill="white" d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z" />
  </Svg>;
}

/** Continue with Instagram, in Instagram's own gradient. `shimmer` sends a band of light across it every few seconds. */
export function InstagramButton({ busy = false, shimmer = false, onPress }: { busy?: boolean; shimmer?: boolean; onPress: () => void }) {
  return <Button size="lg" className="h-auto min-h-14 overflow-hidden py-2" style={styles.instagramButton} isDisabled={busy}
    animation={{ ...buttonFeedback, highlight: { backgroundColor: { value: '#65134f' }, opacity: { value: [0, 0.18] } } }}
    // The orange stays in the corner so the white label sits on pink and purple.
    background={<>
      <LinearGradient colors={['#f58529', '#dd2a7b', '#8134af', '#515bd4']} locations={[0, 0.28, 0.72, 1]}
        start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
      {shimmer && !busy && <Shimmer />}
    </>}
    accessibilityState={{ busy, disabled: busy }}
    accessibilityLabel={busy ? 'Opening Instagram' : 'Continue with Instagram'} onPress={onPress}>
    {busy ? <Spinner color="white" size="sm" /> : <InstagramMark />}
    <Button.Label className="shrink text-center">{busy ? 'Opening Instagram…' : 'Continue with Instagram'}</Button.Label>
  </Button>;
}

const shimmerBand = 90;
// The band leans, so its corners reach past its own width.
const shimmerLean = 24;

function Shimmer() {
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const clock = useSharedValue(0);
  // The band rests off the left edge for most of the loop, then crosses the button.
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(clock.value, [0.7, 1], [-shimmerBand - shimmerLean, width + shimmerLean], 'clamp') },
      { skewX: '-20deg' },
    ],
  }));

  useEffect(() => {
    if (reduceMotion) return;
    clock.set(withRepeat(withTiming(1, { duration: 3600, easing: Easing.linear }), -1));
    return () => { cancelAnimation(clock); clock.set(0); };
  }, [clock, reduceMotion]);

  return <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={({ nativeEvent: { layout } }) => setWidth(layout.width)}>
    <Animated.View style={[styles.shimmer, style]}>
      <LinearGradient colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.35)', 'rgba(255,255,255,0)']}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
    </Animated.View>
  </View>;
}

function InstagramMark() {
  return <View aria-hidden className="size-5 items-center justify-center rounded-[5px] border-2 border-white">
    <View className="size-2 rounded-full border-2 border-white" />
    <View className="absolute rounded-full bg-white" style={{ right: 2, top: 2, width: 2, height: 2 }} />
  </View>;
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', flex: 1, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 12, gap: 20 },
  header: { minHeight: 36, marginBottom: 4, alignItems: 'center', justifyContent: 'center' },
  hero: { flex: 1, minHeight: 0, alignItems: 'center', gap: 8 },
  // The light spreads past the globe's square, so its edge never shows.
  glow: { position: 'absolute', top: '-20%', bottom: '-20%', left: '-30%', right: '-30%' },
  globeSpace: { flex: 1, minHeight: 0, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  intro: { alignSelf: 'stretch', alignItems: 'center', gap: 16 },
  title: { ...brandTypeface, color: stan.ink, letterSpacing: -2.5, textAlign: 'center' },
  titleAccent: { color: stan.accent },
  tagline: { alignItems: 'center' },
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 2 },
  tagSoft: { color: stan.muted, fontFamily: font.medium, textAlign: 'center' },
  // A marker swipe: tilted, with uneven corners so it reads as drawn rather than a chip.
  marker: {
    backgroundColor: stan.accent, paddingHorizontal: 9, paddingVertical: 1, transform: [{ rotate: '-1.5deg' }],
    borderTopLeftRadius: 9, borderBottomRightRadius: 9, borderTopRightRadius: 4, borderBottomLeftRadius: 4,
  },
  markerText: { ...brandTypeface, color: 'white', letterSpacing: -0.3 },
  pop: { paddingBottom: 4 },
  tagPop: { ...brandTypeface, color: stan.ink, letterSpacing: -0.3, textAlign: 'center' },
  underline: { position: 'absolute', left: -4, bottom: -2 },
  actions: { gap: 8 },
  instagramButton: { backgroundColor: '#dd2a7b' },
  facebookButton: { backgroundColor: '#0866ff' },
  shimmer: { position: 'absolute', top: 0, bottom: 0, left: 0, width: shimmerBand },
});
