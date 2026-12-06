import { font, stan } from './theme';
import { createContext, useContext, type ReactNode } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

/** True in test mode, where every answer is a fixture. A real sign-in is never test mode, whatever its circle is flagged as. */
export const DemoContext = createContext(false);

/** "Test mode", while the data is made up. Tabs with a large title show it under the title. */
export function DemoBadge({ above = false, onBrand = false }: { above?: boolean; onBrand?: boolean }) {
  if (!useContext(DemoContext)) return null;
  // On Stan's purple it is a white tag, as their chips sit on colour.
  const badge = <Text style={[styles.badge, onBrand && styles.badgeOnBrand]} allowFontScaling={false}>Test mode</Text>;
  return above ? <View style={styles.badgeAbove} pointerEvents="none">{badge}</View> : badge;
}

export const brandTypeface = { fontFamily: 'PlusJakartaSans_800ExtraBold', fontWeight: 'normal' } as const;

export const brandMark = require('../../assets/stan-connect-mark.png');

export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return <View style={styles.lockup}>
    <Image source={brandMark} accessible={false} style={compact ? styles.smallMark : styles.mark} />
    <Text numberOfLines={1} style={[styles.wordmark, compact && styles.smallWordmark]}>Stan CONNECT</Text>
    <DemoBadge />
  </View>;
}

export function LandingBrandLockup() {
  const text = [styles.wordmark, styles.smallWordmark];
  return <View style={styles.lockup}>
    <View style={styles.wordmarkRow} accessible accessibilityRole="image" accessibilityLabel="Stan CONNECT">
      <Text numberOfLines={1} style={text} allowFontScaling={false}>Stan C</Text>
      <Image source={brandMark} accessible={false} style={styles.titleMark} />
      <Text numberOfLines={1} style={text} allowFontScaling={false}>NNECT</Text>
    </View>
    <DemoBadge />
  </View>;
}

/** CONNECT with the Stan mark as its O, centred in a top bar, alone or between its buttons. */
export function ConnectTitle({ light = false }: { light?: boolean }) {
  const demo = useContext(DemoContext);
  const text = [styles.titleText, light && styles.lightText];
  return <View style={styles.title} accessible accessibilityRole="header" accessibilityLabel={demo ? 'Stan Connect, test mode' : 'Stan Connect'}>
    {/* A logo, so it keeps its size: the mark is fixed and the bar has no room to grow. */}
    <Text style={text} allowFontScaling={false}>C</Text>
    <Image source={brandMark} style={[styles.titleMark, light && styles.titleMarkLight]} />
    <Text style={text} allowFontScaling={false}>NNECT</Text>
    <DemoBadge above />
  </View>;
}

/**
 * The top bar of a screen with no buttons of its own, or with only a menu on its left.
 * Feed draws the same bar with its buttons.
 */
export function TitleBar({ left }: { left?: ReactNode }) {
  return <View style={styles.bar}>
    {/* Two equal sides keep the title centred. */}
    {left !== undefined && <View style={styles.side}>{left}</View>}
    <ConnectTitle />
    {left !== undefined && <View style={styles.side} />}
  </View>;
}

const styles = StyleSheet.create({
  bar: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: stan.line, backgroundColor: stan.page },
  title: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  side: { flex: 1, flexDirection: 'row' },
  // The mark stands in for the O: sized to the capitals and nudged onto their optical centre.
  titleMark: { width: 17, height: 17, marginHorizontal: 1.5, marginTop: 1 },
  // On Stan's purple the mark gets a white ring, or its own purple would vanish into the page.
  titleMarkLight: { borderRadius: 8.5, borderWidth: 1.5, borderColor: '#ffffff' },
  titleText: { ...brandTypeface, fontSize: 22, letterSpacing: -0.4, color: stan.ink },
  lightText: { color: '#fff' },
  badge: { fontSize: 9, lineHeight: 12, fontFamily: font.semibold, color: stan.accent, backgroundColor: stan.tint,
    borderRadius: 6, paddingHorizontal: 5, overflow: 'hidden' },
  // Sits in the bar's spare room over the title, so the bar keeps its height.
  badgeOnBrand: { fontSize: 11, lineHeight: 14, paddingHorizontal: 8, paddingVertical: 3, color: stan.ink, backgroundColor: stan.surface },
  badgeAbove: { position: 'absolute', top: -10, left: 0, right: 0, alignItems: 'center' },
  lockup: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 9 },
  wordmarkRow: { flexDirection: 'row', alignItems: 'center' },
  mark: { width: 40, height: 40 },
  smallMark: { width: 30, height: 30 },
  wordmark: { ...brandTypeface, fontSize: 27, letterSpacing: -0.8, color: stan.ink, flexShrink: 1 },
  smallWordmark: { fontSize: 20, letterSpacing: -0.55 },
});
