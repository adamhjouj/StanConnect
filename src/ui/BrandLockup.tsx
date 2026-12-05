import { Image, StyleSheet, Text, View } from 'react-native';

export const brandTypeface = { fontFamily: 'PlusJakartaSans_800ExtraBold', fontWeight: 'normal' } as const;

export const brandMark = require('../../assets/stan-connect-mark.png');

export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return <View style={styles.lockup}>
    <Image source={brandMark} accessible={false} style={compact ? styles.smallMark : styles.mark} />
    <Text numberOfLines={1} style={[styles.wordmark, compact && styles.smallWordmark]}>Stan CONNECT</Text>
  </View>;
}

const styles = StyleSheet.create({
  lockup: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 9 },
  mark: { width: 40, height: 40 },
  smallMark: { width: 30, height: 30 },
  wordmark: { ...brandTypeface, fontSize: 27, letterSpacing: -0.8, color: '#142658', flexShrink: 1 },
  smallWordmark: { fontSize: 20, letterSpacing: -0.55 },
});
