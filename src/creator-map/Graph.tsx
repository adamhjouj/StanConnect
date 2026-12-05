import { useEffect, useMemo, useState, type RefObject } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { UserRound } from '../ui/icons';
import { type Camera } from './camera';
import { layoutWeb, nodeSizes, type Point } from './layout';
import { personLabel, webColors, type WebPerson } from './people';
import { WebViewport } from './Viewport';

function fraction(value: number) { return value - Math.floor(value); }

const stars = Array.from({ length: 220 }, (_, index) => ({
  x: fraction(Math.sin(index * 127.1 + 8.3) * 43758.5453),
  y: fraction(Math.sin(index * 311.7 + 3.9) * 22578.1459),
  radius: index % 9 === 0 ? 1.2 : 0.6,
  opacity: 0.12 + index % 5 * 0.085,
}));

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
      <Svg width={width} height={height} pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="web-night" cx="51%" cy="45%" rx="77%" ry="69%">
            <Stop offset="0" stopColor="#202044" />
            <Stop offset="0.56" stopColor="#14152c" />
            <Stop offset="1" stopColor="#0c0e21" />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#web-night)" />
        {stars.map((star, index) => <Circle key={index} cx={star.x * width} cy={star.y * height}
          r={star.radius} fill="#bbc2ff" opacity={star.opacity} />)}
      </Svg>
      <WebViewport camera={camera} anchor={anchor} world={world}>
        <Svg width={world.width} height={world.height} pointerEvents="none" style={StyleSheet.absoluteFill}>
          {[95, 158, 236, 324].map(radius => <Circle key={radius} cx={central.x} cy={central.y}
            r={radius} stroke="#8984c3" strokeOpacity={radius === 95 ? 0.26 : 0.15} strokeDasharray={radius === 95 ? undefined : '3 6'} fill="none" />)}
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
    borderColor: color, backgroundColor: kind === 'you' ? '#c8f8ff' : kind === 'creator' ? '#322852' : '#1c413f' }]}>
    {uri ? <Image key={uri} source={{ uri }} accessible={false} resizeMode="cover"
      onError={() => setFailed(previous => [...previous.slice(-1), uri])} style={styles.avatarPhoto} />
      : <UserRound size={size * 0.52} color={kind === 'you' ? '#142c47' : color} aria-hidden />}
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
        borderColor: primary ? color + '90' : color + '45', backgroundColor: color + '16',
        boxShadow: `0 0 ${primary ? 27 : 17}px ${color}${primary ? '64' : '3d'}` }]} />
      <MapAvatar person={person} size={size} />
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.nodeLabel,
        primary && { backgroundColor: color, color: '#171832', borderColor: color }]}>{label}</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  graph: { flex: 1, overflow: 'hidden', backgroundColor: '#0c0e21' },
  node: { position: 'absolute', width: 128, alignItems: 'center' },
  nodeTarget: { alignItems: 'center', gap: 8 },
  nodePressed: { opacity: 0.72 },
  front: { zIndex: 1 },
  avatar: { justifyContent: 'center', alignItems: 'center', borderWidth: 1.5, overflow: 'hidden' },
  avatarPhoto: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  halo: { position: 'absolute', top: -6, borderWidth: 1 },
  nodeLabel: { maxWidth: 106, overflow: 'hidden', borderColor: '#373956', borderWidth: 1, color: '#eeeaff',
    backgroundColor: '#181b35', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2, fontSize: 11, fontWeight: '700' },
});
