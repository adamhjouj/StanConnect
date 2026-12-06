import { LinearGradient } from 'expo-linear-gradient';
import { Stack } from 'expo-router';
import { useContext, useState, type ReactElement, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type RefreshControlProps } from 'react-native';
import { DemoBadge, DemoContext } from '../ui/BrandLockup';
import { barTitles, palette, stan } from '../ui/theme';

/** A tab's own name as the system's large title, which folds into the bar as the page scrolls. */
export function LargeTitle({ title }: { title: string }) {
  return <Stack.Screen options={{ headerShown: true, title, headerLargeTitle: true, headerTransparent: true,
    headerShadowVisible: false, headerLargeTitleShadowVisible: false, ...barTitles, headerTintColor: stan.ink }} />;
}

/** The Stan tints a tab can wash its top in, so each tab has its own colour (see `palette` in theme.ts). */
const washes = { iris: palette.iris100, sky: palette.skyLight, mint: palette.mintLight, gold: palette.goldLight } as const;
export type Wash = keyof typeof washes;

/**
 * A tab's root: the large title over a wash of the tab's colour that fades into the paper, then its content.
 * The list is the page's first view, or the large title wouldn't fold into the bar; the wash rides in it and scrolls away.
 */
export function TabPage({ title, wash, refreshControl, toolbar, children }: {
  title: string; wash?: Wash; refreshControl?: ReactElement<RefreshControlProps>; toolbar?: ReactNode; children: ReactNode;
}) {
  const demo = useContext(DemoContext);
  return <>
    <LargeTitle title={title} />
    {toolbar}
    <ScrollView style={styles.page} contentInsetAdjustmentBehavior="automatic" automaticallyAdjustsScrollIndicatorInsets
      automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerClassName="mx-auto w-full max-w-2xl pb-10" refreshControl={refreshControl}>
      {/* Reaches up under the bar and out past the edges, so the tint starts at the top of the screen at any width. */}
      {wash && <LinearGradient pointerEvents="none" colors={[washes[wash], 'rgba(250, 248, 244, 0)']} locations={[0.51, 0.91]}
        style={styles.wash} />}
      {demo && <View style={styles.demo}><DemoBadge /></View>}
      {children}
    </ScrollView>
  </>;
}

const notPulled = Symbol('not pulled');

/** Pull to refresh that keeps spinning until the list has new data, as iOS lists do. `settled` is the last result of the read. */
export function usePullRefresh(settled: unknown, refresh: () => void) {
  const [pulled, setPulled] = useState<unknown>(notPulled);
  // The read returns a new object each time, so the spinner stops when `settled` is no longer the one that was pulled.
  return <RefreshControl tintColor={stan.muted} refreshing={pulled === settled}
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
  segments: { flexDirection: 'row', padding: 2, borderRadius: 10, borderCurve: 'continuous', backgroundColor: stan.soft },
  segment: { flex: 1, minHeight: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderCurve: 'continuous' },
  segmentOn: { backgroundColor: '#fff', boxShadow: '0 1px 3px rgba(17, 13, 36, 0.12)' },
  segmentPressed: { backgroundColor: 'rgba(255, 255, 255, 0.55)' },
  segmentText: { fontSize: 14, fontWeight: '500', color: stan.muted },
  segmentTextOn: { fontWeight: '600', color: stan.ink },
  page: { flex: 1 },
  wash: { position: 'absolute', top: -400, left: -1000, right: -1000, height: 760 },
  // 16 from the edge, under the large title's first letter, as every tab's content is.
  demo: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 2, paddingBottom: 8 },
});
