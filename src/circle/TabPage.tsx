import { Stack } from 'expo-router';
import { useContext, useState, type ReactElement, type ReactNode } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type RefreshControlProps } from 'react-native';
import { DemoBadge, DemoContext } from '../ui/BrandLockup';
import { BrandBand, brandBar } from '../ui/StanKit';
import { font, stan, type } from '../ui/theme';
import type { Glyph } from '../ui/glyphs';

type TabAction = {
  symbol: 'plus' | 'magnifyingglass' | 'bubble.left.and.bubble.right' | 'bell' | 'xmark';
  icon: Glyph;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  badge?: string;
};

function TabToolbar({ actions, placement }: { actions: readonly TabAction[]; placement: 'left' | 'right' }) {
  if (!actions.length) return null;
  if (Platform.OS === 'web') return <View style={styles.tools}>
    {actions.map(({ icon: Icon, label, disabled, badge, onPress, symbol }) =>
      <Pressable key={symbol} disabled={disabled} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
        style={({ pressed }) => [styles.tool, pressed && styles.toolPressed, disabled && styles.toolDisabled]}>
        <Icon color={stan.onBrand} size={21} aria-hidden />
        {badge && <Text style={styles.badge} aria-hidden>{badge}</Text>}
      </Pressable>)}
  </View>;
  return <Stack.Toolbar placement={placement}>
    {actions.map(({ label, disabled, badge, onPress, symbol }) =>
      <Stack.Toolbar.Button key={symbol} icon={symbol} accessibilityLabel={label} disabled={disabled} onPress={onPress}>
        {badge && <Stack.Toolbar.Badge>{badge}</Stack.Toolbar.Badge>}
      </Stack.Toolbar.Button>)}
  </Stack.Toolbar>;
}

/** The large title and hero share the purple surface under the tab's toolbar. */
export function TabPage({ title, hero, refreshControl, left = [], right = [], children }: {
  title: string; hero?: ReactNode; refreshControl?: ReactElement<RefreshControlProps>; children: ReactNode;
  left?: readonly TabAction[]; right?: readonly TabAction[];
}) {
  const demo = useContext(DemoContext);
  const web = Platform.OS === 'web';
  const [collapsed, setCollapsed] = useState(false);
  return <>
    <Stack.Screen options={{ ...brandBar, headerShown: !web, title, headerLargeTitle: true }} />
    {web ? <View style={styles.toolbar}>
      <View style={styles.toolbarSide}><TabToolbar actions={left} placement="left" /></View>
      {collapsed && <Text style={styles.smallTitle}>{title}</Text>}
      <View style={[styles.toolbarSide, styles.end]}><TabToolbar actions={right} placement="right" /></View>
    </View> : <>
      <TabToolbar actions={left} placement="left" />
      <TabToolbar actions={right} placement="right" />
    </>}
    <ScrollView style={styles.page} contentInsetAdjustmentBehavior="automatic" automaticallyAdjustsScrollIndicatorInsets
      automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      onScroll={web ? event => setCollapsed(event.nativeEvent.contentOffset.y >= 52) : undefined}
      scrollEventThrottle={32} contentContainerClassName="mx-auto w-full max-w-2xl pb-10" refreshControl={refreshControl}>
      <BrandBand>
        {web && <Text accessibilityRole="header" style={styles.largeTitle}>{title}</Text>}
        {demo && <View style={styles.demo}><DemoBadge onBrand /></View>}
        {hero}
      </BrandBand>
      {children}
    </ScrollView>
  </>;
}

const notPulled = Symbol('not pulled');

/** Pull to refresh that keeps spinning until the list has new data, as iOS lists do. `settled` is the last result of the read. */
export function usePullRefresh(settled: unknown, refresh: () => void) {
  const [pulled, setPulled] = useState<unknown>(notPulled);
  // The read returns a new object each time, so the spinner stops when `settled` is no longer the one that was pulled.
  // White, on the purple that a pull reveals.
  return <RefreshControl tintColor={stan.onBrand} refreshing={pulled === settled}
    onRefresh={() => { setPulled(settled); refresh(); }} />;
}

/**
 * Two to four choices in a soft track, the chosen one lifted onto white: the segmented control iOS draws.
 * `radio` reads them as a setting to pick rather than views to switch between.
 */
export function Segments<Value extends string>({ value, options, onChange, radio = false, disabled = false }: {
  value: Value; options: { value: Value; label: string }[]; onChange: (value: Value) => void; radio?: boolean; disabled?: boolean;
}) {
  return <View style={styles.segments} accessibilityRole={radio ? 'radiogroup' : 'tablist'}>
    {options.map(option => {
      const on = option.value === value;
      return <Pressable key={option.value} accessibilityRole={radio ? 'radio' : 'tab'} disabled={disabled}
        accessibilityState={radio ? { checked: on, disabled } : { selected: on, disabled }} onPress={() => onChange(option.value)}
        style={({ pressed }) => [styles.segment, on && styles.segmentOn, pressed && !on && styles.segmentPressed]}>
        <Text style={[styles.segmentText, on && styles.segmentTextOn]}>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  segments: { flexDirection: 'row', padding: 3, borderRadius: 999, borderCurve: 'continuous', backgroundColor: stan.soft },
  segment: { flex: 1, minHeight: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 999, borderCurve: 'continuous' },
  segmentOn: { backgroundColor: stan.accent, boxShadow: '0 12px 28px rgba(99, 85, 255, 0.18)' },
  segmentPressed: { backgroundColor: stan.tint },
  segmentText: { fontFamily: font.semibold, fontSize: 14, color: stan.muted },
  segmentTextOn: { fontFamily: font.bold, color: stan.onBrand },
  page: { flex: 1 },
  toolbar: { minHeight: 44, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: stan.accent },
  toolbarSide: { flex: 1, flexDirection: 'row' },
  end: { justifyContent: 'flex-end' },
  tools: { flexDirection: 'row', gap: 2 },
  tool: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  toolPressed: { backgroundColor: 'rgba(255,255,255,0.18)' },
  toolDisabled: { opacity: 0.4 },
  badge: { position: 'absolute', top: 0, right: 0, color: stan.accent, backgroundColor: stan.onBrand,
    fontFamily: font.bold, fontSize: 10, paddingHorizontal: 4, borderRadius: 8 },
  largeTitle: { ...type.largeTitle, paddingHorizontal: 16, paddingVertical: 8, color: stan.onBrand },
  smallTitle: { position: 'absolute', left: '50%', transform: [{ translateX: '-50%' }],
    fontFamily: font.heavy, fontSize: 17, color: stan.onBrand },
  // 16 from the edge, under the large title's first letter, as every tab's content is.
  demo: { flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 12 },
});
