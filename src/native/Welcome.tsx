import { Button } from 'heroui-native/button';
import { Spinner } from 'heroui-native/spinner';
import { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { CircleDirectory, Me } from '../../web/lib/contracts/member';
import { useRead, useRuntime } from '../circle/runtime';
import { BrandLockup, brandTypeface } from '../ui/BrandLockup';
import { ArrowRight } from '../ui/icons';
import { buttonFeedback } from '../ui/nativeMotion';
import { useErrorToast } from '../ui/toast.native';
import { ConnectionGlobe } from './ConnectionGlobe';

export function Welcome({ me }: { me?: Me }) {
  const { instagram, startInstagramFor, navigate, accountPath } = useRuntime();
  const { width } = useWindowDimensions();
  // The globe takes whatever height is left so the page never needs to scroll.
  const [globeSpace, setGlobeSpace] = useState(0);
  const { data } = useRead<CircleDirectory>(me?.membership?.status === 'admitted' ? '/circle' : null);
  const contentWidth = width - 48;
  const globeSize = Math.floor(Math.min(390, globeSpace, contentWidth));
  const titleSize = Math.min(53, contentWidth / 6.6);
  const tagSize = Math.min(17, contentWidth / 19);
  const busy = instagram.phase === 'starting';
  useErrorToast(instagram.phase === 'error' ? instagram.message : null);

  return <View style={styles.page}>
    <View style={styles.header}>
      <BrandLockup compact />
    </View>

    <View style={styles.hero}>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={[styles.title, { fontSize: titleSize, lineHeight: titleSize * 1.03 }]}>
          Meet your{'\n'}<Text style={styles.titleAccent}>Creator Twin.</Text>
        </Text>
        <View accessible accessibilityRole="text" style={styles.tagline}
          accessibilityLabel="Find new creator friends through the creators that inspire you both.">
          <View style={styles.tagRow}>
            <Text style={[styles.tagSoft, { fontSize: tagSize }]}>Find</Text>
            <View style={styles.marker}>
              <Text style={[styles.markerText, { fontSize: tagSize, lineHeight: tagSize * 1.45 }]}>new creator friends</Text>
              <Svg width={14} height={14} viewBox="0 0 24 24" style={styles.sparkle}>
                <Path d="M12 1C12.8 7.5 16.5 11.2 23 12C16.5 12.8 12.8 16.5 12 23C11.2 16.5 7.5 12.8 1 12C7.5 11.2 11.2 7.5 12 1Z"
                  fill="none" stroke="#191635" strokeWidth={2} strokeLinejoin="round" />
              </Svg>
            </View>
          </View>
          <Text style={[styles.tagSoft, { fontSize: tagSize, lineHeight: tagSize * 1.55 }]}>
            <Text style={[styles.tagSerif, { fontSize: tagSize * 1.45 }]}>through</Text>{' '}
            <Text style={styles.tagBold}>the creators</Text> that
          </Text>
          <View>
            <Text style={[styles.tagPop, { fontSize: tagSize * 1.2, lineHeight: tagSize * 1.45 }]}>inspire you both.</Text>
            <Svg width="110%" height={14} viewBox="0 0 220 14" preserveAspectRatio="none" style={styles.scribble}>
              <Path d="M3 10C40 7 100 6 150 7C166 7.5 176 10 172 12.5C168 14 160 11 168 8C180 4 200 5 217 3"
                fill="none" stroke="#5141ca" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </View>
        </View>
      </View>

      <View style={styles.globeSpace} onLayout={({ nativeEvent: { layout } }) => setGlobeSpace(layout.height)}>
        {globeSize > 0 && <ConnectionGlobe size={globeSize} count={data?.completedMeetings} />}
      </View>
    </View>

    <View style={styles.actions}>
      {me ? <Button size="lg" className="h-auto min-h-14 py-2" animation={buttonFeedback}
        onPress={() => navigate(accountPath(me.destination))}>
        <Button.Label className="shrink text-center">Open my account</Button.Label><ArrowRight size={18} color="white" aria-hidden />
      </Button> : <>
        <Button size="lg" className="h-auto min-h-14 py-2" isDisabled={busy} animation={buttonFeedback}
          accessibilityState={{ busy, disabled: busy }}
          accessibilityLabel={busy ? 'Opening Instagram' : 'Continue with Instagram'} onPress={() => startInstagramFor()}>
          {busy ? <Spinner color="white" size="sm" /> : <InstagramMark />}
          <Button.Label className="shrink text-center">{busy ? 'Opening Instagram…' : 'Continue with Instagram'}</Button.Label>
        </Button>
        <Button variant="ghost" className="h-auto min-h-11 py-2" animation={buttonFeedback} onPress={() => navigate('/sign-in')}>
          <Button.Label className="shrink text-center text-accent">Sign in with email</Button.Label>
        </Button>
      </>}
    </View>
  </View>;
}

function InstagramMark() {
  return <View aria-hidden className="size-5 items-center justify-center rounded-[5px] border-2 border-white">
    <View className="size-2 rounded-full border-2 border-white" />
    <View className="absolute right-0.5 top-0.5 size-0.5 rounded-full bg-white" />
  </View>;
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', flex: 1, paddingHorizontal: 24, paddingTop: 0, paddingBottom: 8, gap: 22 },
  header: { minHeight: 36, marginBottom: 10, alignItems: 'center', justifyContent: 'center' },
  hero: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', gap: 22 },
  globeSpace: { flex: 1, minHeight: 0, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  intro: { alignSelf: 'stretch', alignItems: 'center', gap: 11 },
  title: { ...brandTypeface, color: '#191635', letterSpacing: -2.5, textAlign: 'center' },
  titleAccent: { color: '#5141ca' },
  tagline: { alignItems: 'center', gap: 2 },
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tagSoft: { color: '#625d72', fontWeight: '500', textAlign: 'center' },
  // A marker swipe: tilted, with uneven corners so it reads as drawn rather than a chip.
  marker: {
    backgroundColor: '#5141ca', paddingHorizontal: 8, transform: [{ rotate: '-1.5deg' }],
    borderTopLeftRadius: 9, borderBottomRightRadius: 9, borderTopRightRadius: 4, borderBottomLeftRadius: 4,
  },
  markerText: { ...brandTypeface, color: 'white', letterSpacing: -0.3 },
  sparkle: { position: 'absolute', top: -12, right: -13 },
  tagSerif: { fontFamily: 'InstrumentSerif_400Regular_Italic', color: '#191635' },
  tagBold: { ...brandTypeface, color: '#191635', letterSpacing: -0.3 },
  tagPop: { ...brandTypeface, color: '#191635', letterSpacing: -0.5 },
  scribble: { position: 'absolute', left: '-5%', bottom: -9 },
  actions: { gap: 5 },
});
