import { useMemo, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MapAvatar } from '../creator-map/Globe';
import { clusterPeople, placeName, type LngLat, type WebPerson } from '../creator-map/people';
import { Activity, Globe, MapPin, UsersRound, type Glyph } from '../ui/glyphs';
import { Bone, Pending } from '../ui/Kit';
import { CountUp } from '../ui/StanKit';
import { font, palette, stan } from '../ui/theme';

// Within this many degrees a place counts as the one the globe is showing.
const SAME_PLACE = 0.5;

/**
 * What's on the globe, in numbers and places: how many people, in how many cities, and how much happened this week;
 * then a chip per place that flies the globe there.
 */
export function NetworkPulse({ people, fresh, view, onFly }: {
  people: WebPerson[];
  /** How many things happened in the network this week. */
  fresh: number;
  view: LngLat | null;
  onFly: (place: LngLat | null) => void;
}) {
  const others = useMemo(() => people.filter(person => person.kind !== 'you'), [people]);
  const places = useMemo(() => clusterPeople(others, 4).sort((a, b) => b.people.length - a.people.length), [others]);
  // Countries or regions someone is only roughly placed in aren't cities.
  const cities = places.filter(cluster => cluster.exact).length;
  if (!others.length) return null;
  return <View style={styles.pulse}>
    <View style={styles.tiles}>
      <Tile id="network-people" icon={UsersRound} value={others.length} label={others.length === 1 ? 'Person' : 'People'}
        tint={palette.primaryLight} mark={stan.accent} />
      <Tile id="network-places" icon={MapPin} value={cities} label={cities === 1 ? 'City' : 'Cities'}
        tint={palette.skyLight} mark={palette.sky} />
      <Tile id="network-fresh" icon={Activity} value={fresh} label="This week" tint={palette.mintLight} mark={palette.mintDark} />
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.places}
      accessibilityLabel="Places in your network">
      <Chip label="Everywhere" count={others.length} on={!view} onPress={() => onFly(null)}
        hint="Shows the whole globe" mark={<View style={styles.everywhere}><Globe size={15} color={!view ? '#fff' : stan.accent} aria-hidden /></View>} />
      {places.map(cluster => {
        const on = !!view && Math.abs(view[0] - cluster.place[0]) < SAME_PLACE && Math.abs(view[1] - cluster.place[1]) < SAME_PLACE;
        return <Chip key={cluster.id} label={placeName(cluster.people[0]) ?? ''} count={cluster.people.length} on={on}
          hint="Flies the globe there" onPress={() => onFly(cluster.place)}
          mark={<View style={styles.faces}>
            {cluster.people.slice(0, 3).map((person, index) => <View key={person.id} style={[styles.face, index > 0 && styles.faceStacked]}>
              <MapAvatar person={person} size={22} />
            </View>)}
          </View>} />;
      })}
    </ScrollView>
  </View>;
}

/** The pulse while the network loads: its three tiles and the row of places. */
export function NetworkPulsePending() {
  return <Pending style={styles.pulse}>
    <View style={styles.tiles}>{[0, 1, 2].map(index => <Bone key={index} height={93} style={styles.tile} />)}</View>
    <View style={[styles.places, styles.placesPending]}>
      {[136, 118, 104].map(width => <Bone key={width} width={width} height={40} radius={20} />)}
    </View>
  </Pending>;
}

function Tile({ id, icon: Icon, value, label, tint, mark }: {
  id: string; icon: Glyph; value: number; label: string; tint: string; mark: string;
}) {
  return <View style={[styles.tile, { backgroundColor: tint }]} accessible accessibilityLabel={`${value} ${label}`}>
    <Icon size={16} color={mark} aria-hidden />
    <CountUp id={id} value={value} style={styles.figure} />
    <Text style={styles.label} numberOfLines={1}>{label}</Text>
  </View>;
}

function Chip({ label, count, on, hint, mark, onPress }: {
  label: string; count: number; on: boolean; hint: string; mark: ReactNode; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${count}`} accessibilityHint={hint}
    accessibilityState={{ selected: on }} onPress={onPress}
    style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.chipPressed]}>
    {mark}
    <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{label}</Text>
    <Text style={[styles.chipCount, on && styles.chipTextOn]}>{count}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  pulse: { gap: 14, paddingTop: 4, paddingBottom: 8 },
  tiles: { flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  tile: { flex: 1, gap: 2, paddingHorizontal: 12, paddingTop: 11, paddingBottom: 10, borderRadius: 18, borderCurve: 'continuous' },
  figure: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 26, lineHeight: 31, letterSpacing: -0.8, color: palette.navy,
    fontVariant: ['tabular-nums'], marginTop: 4 },
  label: { fontSize: 13, lineHeight: 17, fontFamily: font.semibold, color: stan.muted },
  places: { gap: 8, paddingHorizontal: 16 },
  placesPending: { flexDirection: 'row', overflow: 'hidden' },
  chip: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 6, paddingRight: 12, borderRadius: 20,
    borderCurve: 'continuous', backgroundColor: stan.page, borderWidth: StyleSheet.hairlineWidth, borderColor: stan.line },
  chipOn: { backgroundColor: stan.accent, borderColor: stan.accent },
  chipPressed: { opacity: 0.7 },
  chipText: { fontSize: 15, fontFamily: font.semibold, color: stan.ink, maxWidth: 140 },
  chipTextOn: { color: '#fff' },
  chipCount: { fontSize: 13, fontFamily: font.bold, color: stan.muted, fontVariant: ['tabular-nums'] },
  everywhere: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  faces: { flexDirection: 'row' },
  face: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#fff' },
  faceStacked: { marginLeft: -10 },
});
