import { brand, font, palette, stan } from '../ui/theme';
import { PressableFeedback } from 'heroui-native/pressable-feedback';
import { useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import type { GlobeLook, GlobeScene } from '../globe/scene';
import { ConnectionGlobe } from '../native/ConnectionGlobe';
import { useAvatar } from '../ui/avatar';
import { InitialsFace } from '../ui/StanKit';
import { buttonFeedback } from '../ui/nativeMotion';
import { clusterPeople, personLabel, webColors, type Cluster, type LngLat, type WebPerson } from './people';

type Marker = { key: string; cluster: Cluster; people: WebPerson[]; dx: number; dy: number; width: number; height: number };

const AVATAR = 38;
const PILL_AVATAR = 30;
const PILL_STEP = 19;
const PILL_SHOWN = 3;
const PILL_PAD = 4;
// Clusters cover a region from afar and about a metro area up close.
const FAR_DEGREES = 4;
const NEAR_DEGREES = 0.6;
// Radians a second, about three and a half minutes a turn, so people stay put long enough to tap.
const SPIN_RATE = 0.03;

function extraWidth(count: number) {
  return count > PILL_SHOWN ? 12 + 8 * String(count - PILL_SHOWN).length : 0;
}

/** One avatar per lone person and a pill per group, or every group fanned into a ring when zoomed in. */
function placeMarkers(clusters: Cluster[], spread: boolean): Marker[] {
  return clusters.flatMap(cluster => {
    const { people } = cluster;
    if (people.length === 1 || !spread) {
      const shown = Math.min(people.length, PILL_SHOWN);
      return [people.length === 1
        ? { key: cluster.id, cluster, people, dx: 0, dy: 0, width: AVATAR, height: AVATAR }
        : { key: cluster.id, cluster, people, dx: 0, dy: 0, height: PILL_AVATAR + PILL_PAD * 2,
          width: PILL_PAD * 2 + PILL_AVATAR + (shown - 1) * PILL_STEP + extraWidth(people.length) }];
    }
    // ponytail: one ring, so a few dozen people in one city would spill off screen; add rings or a list if that happens.
    const radius = Math.max(AVATAR, people.length * (AVATAR + 8) / (Math.PI * 2));
    return people.map((person, index) => {
      const angle = index / people.length * Math.PI * 2 - Math.PI / 2;
      return { key: person.id, cluster, people: [person], dx: Math.cos(angle) * radius, dy: Math.sin(angle) * radius,
        width: AVATAR, height: AVATAR };
    });
  });
}

const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
};

type GlobeProps = {
  people: WebPerson[];
  /** The [longitude, latitude] to zoom in on, or null to spin. */
  view: LngLat | null;
  searching: boolean;
  /** False while the tab is out of view, to stop drawing. */
  active: boolean;
  selected?: string;
  onSelect: (person: WebPerson) => void;
  onFocus: (place: LngLat) => void;
  /** Its colours; the white page's when unset. */
  look?: GlobeLook;
};

/**
 * The globe on Stan's purple: white coastlines over lighter purple land, routes in Stan's mint and yellow, and the mark
 * in white, as Stan draws on its own colour.
 */
export const purpleGlobe: GlobeLook = {
  ink: stan.onBrand, land: brand[400], routes: [stan.cta, palette.gold], hub: [stan.cta, stan.onBrand], shade: brand[200],
  highlight: stan.onBrand, search: stan.cta,
};

/** The landing page globe with everyone in your network floating over where they are. */
export function NetworkGlobe({ people, view, searching, active, selected, onSelect, onFocus, look }: GlobeProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [scene, setScene] = useState<GlobeScene>();
  const clusters = useMemo(() => clusterPeople(people, view ? NEAR_DEGREES : FAR_DEGREES), [people, view]);
  const markers = useMemo(() => placeMarkers(clusters, !!view), [clusters, view]);
  // Arcs run from Toronto to each area, whatever the zoom.
  const places = useMemo(() => clusterPeople(people, FAR_DEGREES).map(cluster => cluster.place), [people]);
  const positions = useSharedValue<Record<string, number[]>>({});

  useEffect(() => { scene?.setEndpoints(places); }, [scene, places]);
  useEffect(() => { scene?.focus(view); }, [scene, view]);
  useEffect(() => { scene?.search(searching); }, [scene, searching]);
  // Hold still while someone's details are open. Their sheet covers the globe, so no drag can let go of it meanwhile.
  useEffect(() => { scene?.hold(!!selected); }, [scene, selected]);

  function frame(globe: GlobeScene) {
    const next: Record<string, number[]> = {};
    for (const { id, place } of clusters) {
      const { x, y, facing } = globe.project(place[0], place[1]);
      next[id] = [x * size.width, y * size.height, smoothstep(0.04, 0.3, facing)];
    }
    positions.value = next;
  }

  return <View style={StyleSheet.absoluteFill} onLayout={({ nativeEvent: { layout } }) => {
    setSize(old => old.width === layout.width && old.height === layout.height ? old : { width: layout.width, height: layout.height });
  }}>
    {size.width > 0 && size.height > 0 && <ConnectionGlobe size={size.width} height={size.height} animate
      paused={!active} spinRate={SPIN_RATE} look={look} onScene={setScene} onFrame={frame} />}
    {markers.map(marker => <MarkerView key={marker.key} marker={marker} positions={positions}
      selected={marker.people.length === 1 && marker.people[0].id === selected}
      onPress={() => marker.people.length === 1 ? onSelect(marker.people[0]) : onFocus(marker.cluster.place)} />)}
  </View>;
}

function MarkerView({ marker, positions, selected, onPress }: {
  marker: Marker; positions: SharedValue<Record<string, number[]>>; selected: boolean; onPress: () => void;
}) {
  const { people, width, height, dx, dy, cluster: { id } } = marker;
  const style = useAnimatedStyle(() => {
    const at = positions.value[id];
    // People on the far side of the globe move off screen so they can't be tapped.
    if (!at || at[2] <= 0) return { opacity: 0, transform: [{ translateX: -1000 }, { translateY: -1000 }] };
    return { opacity: at[2], transform: [{ translateX: at[0] + dx - width / 2 },
      { translateY: at[1] + dy - height / 2 }, { scale: 0.8 + 0.2 * at[2] }] };
  });
  const lone = people.length === 1;
  const label = lone ? `${personLabel(people[0])}, ${source[people[0].kind]}` : `${people.length} people here. Zoom in`;
  // The slop is on both: a touch outside the marker's own bounds would never reach the button inside it.
  return <Animated.View hitSlop={6} style={[styles.marker, { width, height }, selected && styles.front, style]}>
    <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }}
      onPress={onPress} hitSlop={6} style={styles.press}>
      {lone ? <View style={[styles.ring, selected && { borderColor: webColors[people[0].kind] }]}>
        <MapAvatar person={people[0]} size={AVATAR - 4} />
      </View> : <View style={[styles.pill, { height }]}>
        {people.slice(0, PILL_SHOWN).map((person, index) => <View key={person.id}
          style={[styles.stacked, index > 0 && { marginLeft: PILL_STEP - PILL_AVATAR }]}>
          <MapAvatar person={person} size={PILL_AVATAR - 4} />
        </View>)}
        {people.length > PILL_SHOWN && <Text allowFontScaling={false} style={[styles.more, { width: extraWidth(people.length) }]}>
          +{people.length - PILL_SHOWN}
        </Text>}
      </View>}
    </PressableFeedback>
  </Animated.View>;
}

const source = { you: 'your profile', creator: 'inspired contact', found: 'found by Connectly', contact: 'direct contact' };

export function MapAvatar({ person, size }: { person: WebPerson; size: number }) {
  const { profile, kind } = person;
  const color = webColors[kind];
  // A contact's Instagram, when Stanley found it, so their photo can come from the API's copy too.
  const handle = kind === 'contact'
    ? person.contact.profiles?.find(found => found.platform === 'Instagram')?.account ?? null
    : profile.handle;
  const photo = useAvatar([profile.avatar, kind === 'contact' ? person.linkedAvatar : undefined], handle);
  const name = kind === 'contact' ? person.contact.name : profile.name || profile.handle;
  return <View accessible={false} style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, borderColor: color }]}>
    <InitialsFace name={name} size={size} />
    {photo.uri && <Image key={photo.uri} source={{ uri: photo.uri }} accessible={false} resizeMode="cover"
      onLoad={photo.onLoad} onError={photo.onError} style={styles.avatarPhoto} />}
  </View>;
}

const shadow = '0 3px 10px rgba(25, 22, 53, 0.18)';
const styles = StyleSheet.create({
  marker: { position: 'absolute', left: 0, top: 0 },
  front: { zIndex: 1 },
  // PressableFeedback clips its contents, which would cut the marker's shadow off.
  press: { flex: 1, overflow: 'visible' },
  ring: { flex: 1, borderRadius: AVATAR / 2, borderWidth: 2, borderColor: '#ffffff', backgroundColor: '#ffffff', boxShadow: shadow },
  pill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: PILL_PAD, borderRadius: 999,
    backgroundColor: '#ffffff', boxShadow: shadow },
  stacked: { width: PILL_AVATAR, height: PILL_AVATAR, borderRadius: PILL_AVATAR / 2, borderWidth: 2, borderColor: '#ffffff',
    backgroundColor: '#ffffff' },
  more: { color: stan.ink, fontSize: 13, fontFamily: font.heavy, textAlign: 'center' },
  avatar: { justifyContent: 'center', alignItems: 'center', borderWidth: 1.5, overflow: 'hidden', backgroundColor: stan.soft },
  avatarPhoto: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
});
