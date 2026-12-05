import { LinearGradient } from 'expo-linear-gradient';
import { Button } from 'heroui-native/button';
import { Spinner } from 'heroui-native/spinner';
import { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { CircleDirectory, Me } from '../../web/lib/contracts/member';
import { useRead, useRuntime } from '../circle/runtime';
import { BrandLockup, brandTypeface } from '../ui/BrandLockup';
import { ArrowRight } from '../ui/icons';
import { buttonFeedback } from '../ui/nativeMotion';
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
  const busy = instagram.phase === 'starting';
  const error = instagram.phase === 'error' ? instagram.message : null;

  return <View style={styles.page}>
    <View style={styles.header}>
      <BrandLockup compact />
    </View>

    <View style={styles.hero}>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={[styles.title, { fontSize: titleSize, lineHeight: titleSize * 1.03 }]}>
          Meet your{'\n'}<Text style={styles.titleAccent}>Content Twin.</Text>
        </Text>
        <Text style={styles.description}>
          Find <Text style={styles.descriptionBold}>new creator friends</Text> <Text style={styles.descriptionItalic}>through</Text>{' '}
          <Text style={styles.descriptionBold}>{'the\u00a0creators'}</Text> that{' '}
          <Text style={styles.descriptionUnderline}>inspire you both</Text>.
        </Text>
      </View>

      <View style={styles.globeSpace} onLayout={({ nativeEvent: { layout } }) => setGlobeSpace(layout.height)}>
        {globeSize > 0 && <ConnectionGlobe size={globeSize} count={data?.completedMeetings} />}
      </View>
    </View>

    <View style={styles.actions}>
      {error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text>}
      {me ? <Button size="lg" className="h-auto min-h-14 py-2" animation={buttonFeedback}
        onPress={() => navigate(accountPath(me.destination))}>
        <Button.Label className="shrink text-center">Open my account</Button.Label><ArrowRight size={18} color="white" aria-hidden />
      </Button> : <>
        <Button size="lg" className="h-auto min-h-14 overflow-hidden py-2" style={styles.instagramButton} isDisabled={busy}
          animation={{
            ...buttonFeedback,
            highlight: { backgroundColor: { value: '#65134f' }, opacity: { value: [0, 0.18] } },
          }}
          background={<LinearGradient colors={['#9229bc', '#bf176f', '#bd384f']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />}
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
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', flex: 1, paddingHorizontal: 24, paddingTop: 14, paddingBottom: 8, gap: 22 },
  header: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  hero: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', gap: 22 },
  globeSpace: { flex: 1, minHeight: 0, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  intro: { alignSelf: 'stretch', alignItems: 'center', gap: 11 },
  title: { ...brandTypeface, color: '#191635', letterSpacing: -2.5, textAlign: 'center' },
  titleAccent: { color: '#5141ca' },
  description: { maxWidth: 335, color: '#625d72', fontSize: 16, lineHeight: 23, textAlign: 'center' },
  descriptionBold: { fontWeight: '700' },
  descriptionItalic: { fontStyle: 'italic' },
  descriptionUnderline: { textDecorationLine: 'underline' },
  actions: { gap: 5 },
  instagramButton: { backgroundColor: '#bf176f' },
  error: { color: '#af3152', paddingBottom: 5, fontSize: 14, lineHeight: 20 },
});
