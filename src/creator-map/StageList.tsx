import { cloneElement, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type RefreshControlProps } from 'react-native';
import Reanimated, { type AnimatedRef, type useAnimatedScrollHandler } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { brand, stan } from '../ui/theme';

/** What the globe's screen gives the list under it, so the globe can follow the list as it scrolls. */
export type StageScroll = {
  view: AnimatedRef<Reanimated.ScrollView>;
  onScroll: ReturnType<typeof useAnimatedScrollHandler>;
  /** The room above the sheet, where the globe shows at full size. */
  top: number;
  /** How far the list scrolls while the globe shrinks; it never comes to rest part of the way. */
  collapse: number;
};

export const SHEET_RADIUS = 24;

/**
 * The list under the globe: a white sheet that starts below the globe and slides up over its room as it scrolls, while the
 * globe shrinks to fit what is left. Past that the rows go under the small globe. A pull from the top shows Stan's purple
 * with the refresh spinner in it, below the globe.
 */
export function StageList({ stage: { view, onScroll, top, collapse }, refreshControl, bottom, children }: {
  stage: StageScroll;
  refreshControl?: ReactElement<RefreshControlProps>;
  bottom: number;
  children: ReactNode;
}) {
  const { height } = useWindowDimensions();
  return <Reanimated.ScrollView ref={view} onScroll={onScroll} scrollEventThrottle={16} keyboardDismissMode="on-drag"
    snapToOffsets={[0, collapse]} snapToEnd={false} style={styles.list} contentContainerStyle={{ paddingTop: top }}
    scrollIndicatorInsets={{ top: top - collapse }}
    refreshControl={refreshControl && cloneElement(refreshControl, { progressViewOffset: top })}>
    <View style={[styles.sheet, { paddingBottom: bottom }]}>
      {children}
      {/* White past the end too, so a bounce at the bottom or a short list never shows the purple behind. */}
      <View pointerEvents="none" style={[styles.past, { height }]} />
    </View>
  </Reanimated.ScrollView>;
}

/**
 * The sheet's top corners, drawn on the globe's lower edge. Rows that scroll under the small globe pass beneath them, so
 * the list keeps its rounded top instead of meeting the purple in a hard line.
 */
export function SheetCorners() {
  return <View pointerEvents="none" style={styles.corners}>
    <Corner />
    <Corner flip />
  </View>;
}

function Corner({ flip = false }: { flip?: boolean }) {
  const r = SHEET_RADIUS;
  return <Svg width={r} height={r} style={flip ? styles.flip : undefined}>
    <Path d={`M0 0H${r}A${r} ${r} 0 0 0 0 ${r}Z`} fill={brand[500]} />
  </Svg>;
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: brand[500] },
  sheet: { borderTopLeftRadius: SHEET_RADIUS, borderTopRightRadius: SHEET_RADIUS, borderCurve: 'continuous',
    backgroundColor: '#ffffff', borderTopWidth: StyleSheet.hairlineWidth, borderColor: stan.line },
  past: { position: 'absolute', top: '100%', left: 0, right: 0, backgroundColor: '#ffffff' },
  corners: { flexDirection: 'row', justifyContent: 'space-between', height: SHEET_RADIUS },
  flip: { transform: [{ scaleX: -1 }] },
});
