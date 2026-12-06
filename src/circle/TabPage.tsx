import { Stack } from 'expo-router';
import { useContext, useState, type ReactElement, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type RefreshControlProps } from 'react-native';
import { DemoBadge, DemoContext } from '../ui/BrandLockup';
import { BrandBand, brandBar } from '../ui/StanKit';
import { font, stan } from '../ui/theme';

/** A tab's own name as the system's large title, white on Stan's purple bar, folding into the bar as the page scrolls. */
export function LargeTitle({ title }: { title: string }) {
  return <Stack.Screen options={{ ...brandBar, headerShown: true, title, headerLargeTitle: true }} />;
}

/**
 * A tab's root: the large title on Stan's purple, which carries on as a band under it holding the tab's `hero`, and ends
 * in Stan's slanted edge before the grey page and its content. The bar, the band and the status bar are one surface.
 * The list is the page's first view, or the large title wouldn't fold into the bar.
 */
export function TabPage({ title, hero, refreshControl, toolbar, children }: {
  title: string; hero?: ReactNode; refreshControl?: ReactElement<RefreshControlProps>; toolbar?: ReactNode; children: ReactNode;
}) {
  const demo = useContext(DemoContext);
  return <>
    <LargeTitle title={title} />
    {toolbar}
    <ScrollView style={styles.page} contentInsetAdjustmentBehavior="automatic" automaticallyAdjustsScrollIndicatorInsets
      automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerClassName="mx-auto w-full max-w-2xl pb-10" refreshControl={refreshControl}>
      <BrandBand>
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
  // 16 from the edge, under the large title's first letter, as every tab's content is.
  demo: { flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 12 },
});
