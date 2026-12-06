import { font } from './theme';
import { usePathname } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRuntime } from '../circle/runtime';
import { clearDemoNote, demoHome, demoNote, demoPersona, subscribeDemo } from '../demoFlow';

/**
 * Demo mode only. Sends the app home whenever the phone changes hands, and shows what the new person has to be told
 * as a notification banner. The real app sends these as pushes (see useMeetTab).
 */
export function DemoBanner() {
  const { navigate, refresh } = useRuntime();
  const { top } = useSafeAreaInsets();
  const persona = useSyncExternalStore(subscribeDemo, demoPersona, demoPersona);
  const note = useSyncExternalStore(subscribeDemo, demoNote, demoNote);
  const [shown, setShown] = useState(false);
  const path = usePathname();

  useEffect(() => {
    refresh();
    navigate(persona ? demoHome() : '/', true);
  }, [navigate, persona, refresh]);

  // A screen that notices the sign-out first sends the app to email sign-in. The script signs in from Welcome.
  useEffect(() => {
    if (!persona && path === '/sign-in') navigate('/', true);
  }, [navigate, path, persona]);

  // It arrives a moment after the home screen, as a push would.
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setShown(true), 1200);
    return () => { clearTimeout(timer); setShown(false); };
  }, [note]);

  if (!note || !shown) return null;
  return <Pressable testID="demo-notification" accessibilityRole="button" accessibilityLabel={`${note.title}. ${note.body}`}
    onPress={() => { clearDemoNote(); navigate(note.path); }} style={[styles.banner, { top: top + 6 }]}>
    <View style={styles.icon}><Text style={styles.mark}>S</Text></View>
    <View style={styles.text}>
      <Text style={styles.app}>STAN CONNECT · now</Text>
      <Text numberOfLines={2} style={styles.title}>{note.title}</Text>
      <Text numberOfLines={2} style={styles.body}>{note.body}</Text>
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  banner: { position: 'absolute', left: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 24,
    borderCurve: 'continuous', backgroundColor: 'rgba(250, 250, 252, 0.97)', boxShadow: '0 10px 30px rgba(25, 22, 53, 0.22)' },
  icon: { width: 40, height: 40, borderRadius: 10, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: '#5141ca' },
  mark: { color: '#ffffff', fontSize: 20, fontFamily: font.heavy },
  text: { flex: 1, minWidth: 0, gap: 1 },
  app: { color: '#77737f', fontSize: 11, fontFamily: font.semibold },
  title: { color: '#191635', fontSize: 15, fontFamily: font.bold },
  body: { color: '#3f3d4a', fontFamily: font.regular, fontSize: 14, lineHeight: 18 },
});
