import { Stack } from 'expo-router';
import { useContext, type ReactElement, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type RefreshControlProps } from 'react-native';
import { DemoBadge, DemoContext } from '../ui/BrandLockup';
import { barTitles, stan } from '../ui/theme';

/** A tab's own name as the system's large title, which folds into the bar as the page scrolls. */
export function LargeTitle({ title }: { title: string }) {
  return <Stack.Screen options={{ headerShown: true, title, headerLargeTitle: true, headerTransparent: true,
    headerShadowVisible: false, headerLargeTitleShadowVisible: false, ...barTitles, headerTintColor: stan.ink }} />;
}

/** A tab's root: the large title, then its content on the white page. */
export function TabPage({ title, refreshControl, toolbar, children }: {
  title: string; refreshControl?: ReactElement<RefreshControlProps>; toolbar?: ReactNode; children: ReactNode;
}) {
  const demo = useContext(DemoContext);
  return <>
    <LargeTitle title={title} />
    {toolbar}
    <ScrollView style={styles.page} contentInsetAdjustmentBehavior="automatic" automaticallyAdjustsScrollIndicatorInsets
      automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerClassName="mx-auto w-full max-w-2xl pb-10" refreshControl={refreshControl}>
      {demo && <View style={styles.demo}><DemoBadge /></View>}
      {children}
    </ScrollView>
  </>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: stan.surface },
  demo: { flexDirection: 'row', paddingHorizontal: 20, paddingTop: 2 },
});
