import { stan } from '../ui/theme';
import { Image, StyleSheet, Text, View } from 'react-native';
import { brandMark } from '../ui/BrandLockup';

/**
 * Connectly, the lookout who spots creators you'd click with, says what it found.
 * Its face is the Stan CONNECT mark, as Stanley's is his own; the message sits in a bubble like one in a chat.
 */
export function ConnectlySays({ message }: { message: string }) {
  return <View style={styles.row} accessible accessibilityLiveRegion="polite" accessibilityLabel={`Connectly: ${message}`}>
    <Image source={brandMark} style={styles.face} accessible={false} />
    <View style={styles.bubble}>
      <Text style={styles.name}>Connectly</Text>
      <Text style={styles.message}>{message}</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  face: { width: 40, height: 40 },
  bubble: { flexShrink: 1, gap: 2, paddingHorizontal: 14, paddingTop: 9, paddingBottom: 10, borderRadius: 20, borderBottomLeftRadius: 6,
    borderCurve: 'continuous', backgroundColor: stan.tint },
  name: { color: stan.accent, fontSize: 13, lineHeight: 17, fontWeight: '700' },
  message: { color: stan.ink, fontSize: 16, lineHeight: 22 },
});
