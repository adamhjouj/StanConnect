import { Image, StyleSheet, Text, View } from 'react-native';

export const brandTypeface = { fontFamily: 'PlusJakartaSans_800ExtraBold', fontWeight: 'normal' } as const;

export const brandMark = require('../../assets/stan-connect-mark.png');

export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return <View style={styles.lockup}>
    <Image source={brandMark} accessible={false} style={compact ? styles.smallMark : styles.mark} />
    <Text numberOfLines={1} style={[styles.wordmark, compact && styles.smallWordmark]}>Stan CONNECT</Text>
  </View>;
}

/** CONNECT with the Stan mark as its O, centred in a top bar. */
export function ConnectTitle() {
  return <View style={styles.title} accessible accessibilityRole="header" accessibilityLabel="Stan Connect">
    {/* A logo, so it keeps its size: the mark is fixed and the bar has no room to grow. */}
    <Text style={styles.titleText} allowFontScaling={false}>C</Text>
    <Image source={brandMark} style={styles.titleMark} />
    <Text style={styles.titleText} allowFontScaling={false}>NNECT</Text>
  </View>;
}

/** The top bar of a tab that has no buttons of its own. Feed draws the same bar with its buttons. */
export function TitleBar() {
  return <View style={styles.bar}><ConnectTitle /></View>;
}

const styles = StyleSheet.create({
  bar: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e6e6e9', backgroundColor: '#f7f7f8' },
  title: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  // The mark stands in for the O: sized to the capitals and nudged onto their optical centre.
  titleMark: { width: 17, height: 17, marginHorizontal: 1.5, marginTop: 1 },
  titleText: { ...brandTypeface, fontSize: 22, letterSpacing: -0.4, color: '#142658' },
  lockup: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 9 },
  mark: { width: 40, height: 40 },
  smallMark: { width: 30, height: 30 },
  wordmark: { ...brandTypeface, fontSize: 27, letterSpacing: -0.8, color: '#142658', flexShrink: 1 },
  smallWordmark: { fontSize: 20, letterSpacing: -0.55 },
});
