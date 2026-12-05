import { useEffect, useMemo, useState, type RefObject } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { UserRound } from '../ui/icons';
import { type Camera } from './camera';
import { layoutWeb, nodeSizes, type Point } from './layout';
import { personLabel, webColors, type WebPerson } from './people';
import { WebViewport } from './Viewport';

type GraphProps = {
  people: WebPerson[];
  selected?: string;
  top: number;
  bottom: number;
  camera: RefObject<Camera | null>;
  focus?: WebPerson;
  onSelect: (person: WebPerson) => void;
};

export function CreatorGraph({ people, selected, top, bottom, camera, focus, onSelect }: GraphProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;
  const world = useMemo(() => layoutWeb(people, width, height), [people, width, height]);
  const anchor = { x: width / 2, y: Math.max(top, (top + height - bottom) / 2) };
  const central = world.center;
  const centeredNode = focus && world.nodes.find(node => node.person.id === focus.id);

  useEffect(() => {
    if (centeredNode) camera.current?.focus(centeredNode);
  }, [camera, centeredNode]);

  return <View style={styles.graph} onLayout={({ nativeEvent: { layout } }) => {
    setSize(old => old.width === layout.width && old.height === layout.height
      ? old : { width: layout.width, height: layout.height });
  }}>
    {width > 0 && height > 0 && <>
      <WebViewport camera={camera} anchor={anchor} world={world}>
        <Svg width={world.width} height={world.height} pointerEvents="none" style={StyleSheet.absoluteFill}>
          {[95, 158, 236, 324].map(radius => <Circle key={radius} cx={central.x} cy={central.y}
            r={radius} stroke="#8e8a99" strokeOpacity={radius === 95 ? 0.35 : 0.22} strokeDasharray={radius === 95 ? undefined : '3 6'} fill="none" />)}
          {world.nodes.map(({ person, x, y }) => {
            if (person.kind === 'you') return null;
            const dx = x - central.x;
            const dy = y - central.y;
            const bend = person.kind === 'creator' ? 0.18 : -0.14;
            const mx = central.x + dx / 2 - dy * bend;
            const my = central.y + dy / 2 + dx * bend;
            const path = `M ${central.x} ${central.y} Q ${mx} ${my} ${x} ${y}`;
            const color = webColors[person.kind];
            const highlighted = selected === person.id;
            return <G key={person.id}>
              <Path d={path} fill="none" stroke={color} strokeOpacity={highlighted ? 0.2 : 0.08} strokeWidth={6} />
              <Path d={path} fill="none" stroke={color} strokeOpacity={highlighted ? 1 : 0.64}
                strokeWidth={highlighted ? 1.8 : 1.15} strokeDasharray={person.kind === 'creator' ? '3 4' : undefined} />
              <Circle cx={(central.x + x) / 4 + mx / 2} cy={(central.y + y) / 4 + my / 2}
                r={highlighted ? 2.6 : 2} fill={color} opacity={highlighted ? 1 : 0.78} />
            </G>;
          })}
        </Svg>
        {world.nodes.map(({ person, x, y }) => <GraphNode key={person.id} person={person} position={{ x, y }}
          selected={selected === person.id} onSelect={() => {
            if (camera.current?.canSelect?.() !== false) onSelect(person);
          }} />)}
      </WebViewport>
    </>}
  </View>;
}

export function MapAvatar({ person, size }: { person: WebPerson; size: number }) {
  const [failed, setFailed] = useState<string[]>([]);
  const { profile, kind } = person;
  const color = webColors[kind];
  const uri = [profile.avatar, kind === 'contact' ? person.linkedAvatar : undefined]
    .find(candidate => candidate && !failed.includes(candidate));
  return <View accessible={false} style={[styles.avatar, { width: size, height: size, borderRadius: size / 2,
    borderColor: color, backgroundColor: '#f1f1f3' }]}>
    {uri ? <Image key={uri} source={{ uri }} accessible={false} resizeMode="cover"
      onError={() => setFailed(previous => [...previous.slice(-1), uri])} style={styles.avatarPhoto} />
      : <UserRound size={size * 0.52} color={color} aria-hidden />}
  </View>;
}

function GraphNode({ person, position, selected, onSelect }: {
  person: WebPerson; position: Point; selected: boolean; onSelect: () => void;
}) {
  const size = nodeSizes[person.kind];
  const color = webColors[person.kind];
  const label = personLabel(person);
  const source = person.kind === 'creator' ? 'inspired contact' : person.kind === 'contact' ? 'direct contact' : 'your profile';
  const primary = person.kind === 'you' || selected;
  return <View pointerEvents="box-none" style={[styles.node, { left: position.x - 64, top: position.y - size / 2 },
    primary && styles.front]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${source}`} accessibilityState={{ selected }}
      onPress={onSelect} style={({ pressed }) => [styles.nodeTarget, pressed && styles.nodePressed]}>
      <View style={[styles.halo, { width: size + 12, height: size + 12, borderRadius: (size + 12) / 2,
        borderColor: primary ? color + '70' : color + '30', backgroundColor: color + '0d' }]} />
      <MapAvatar person={person} size={size} />
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.nodeLabel,
        primary && { backgroundColor: color, color: '#ffffff', borderColor: color }]}>{label}</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  graph: { flex: 1, overflow: 'hidden', backgroundColor: '#f7f7f8' },
  node: { position: 'absolute', width: 128, alignItems: 'center' },
  nodeTarget: { alignItems: 'center', gap: 8 },
  nodePressed: { opacity: 0.72 },
  front: { zIndex: 1 },
  avatar: { justifyContent: 'center', alignItems: 'center', borderWidth: 1.5, overflow: 'hidden' },
  avatarPhoto: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  halo: { position: 'absolute', top: -6, borderWidth: 1 },
  nodeLabel: { maxWidth: 106, overflow: 'hidden', borderColor: '#e6e6e9', borderWidth: 1, color: '#191635',
    backgroundColor: '#ffffff', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2, fontSize: 11, fontWeight: '700' },
});
