import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat,
  withTiming } from 'react-native-reanimated';
import { Check, MapPin } from '../ui/glyphs';
import { font, palette, shadow, stan } from '../ui/theme';
import { MapAvatar } from './Globe';
import type { WebPerson } from './people';

const FACES = 3;

/**
 * The globe's corner note while Stanley finds where people are: a radar ping, how many are left and their faces. Each
 * one found glides to their city on the globe, and the count goes down; when the last is found it says so, then goes.
 */
export function FindingPlaces({ people }: { people: WebPerson[] }) {
  const count = people.length;
  const [last, setLast] = useState(count);
  const [done, setDone] = useState(false);
  if (last !== count) {
    setLast(count);
    setDone(count === 0 && last > 0);
  }
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 2600);
    return () => clearTimeout(timer);
  }, [done]);
  if (!count && !done) return null;
  const label = done ? 'Stanley found where everyone is'
    : `Stanley is finding where ${count === 1 ? personName(people[0]!) : `${count} people`} ${count === 1 ? 'is' : 'are'} based`;
  return <Animated.View entering={FadeIn.duration(240)} exiting={FadeOut.duration(240)} pointerEvents="none" style={styles.pill}
    accessible accessibilityRole="text" accessibilityLiveRegion="polite" accessibilityLabel={label}>
    <Radar done={done} />
    <Text allowFontScaling={false} style={styles.text}>
      {done ? 'All found' : `Finding ${count} location${count === 1 ? '' : 's'}`}
    </Text>
    {!done && <View style={styles.faces}>
      {people.slice(0, FACES).map((person, index) => <View key={person.id} style={[styles.face, index > 0 && styles.stacked]}>
        <MapAvatar person={person} size={18} />
      </View>)}
    </View>}
  </Animated.View>;
}

function personName(person: WebPerson) {
  return person.kind === 'contact' ? person.contact.name : person.profile.name || `@${person.profile.handle}`;
}

/** A pin with a ring going out from it, as a radar sweeps; a mint tick once everyone is found. */
function Radar({ done }: { done: boolean }) {
  const still = useReducedMotion();
  const ping = useSharedValue(0);
  useEffect(() => {
    if (still || done) return;
    ping.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1));
    return () => cancelAnimation(ping);
  }, [done, ping, still]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.6 * (1 - ping.get()), transform: [{ scale: 1 + ping.get() * 0.9 }] }));
  return <View style={[styles.radar, done && styles.radarDone]}>
    {!done && !still && <Animated.View style={[styles.ring, ring]} />}
    {done ? <Check size={12} color={palette.mintDark} weight="bold" aria-hidden />
      : <MapPin size={12} color={stan.accent} weight="fill" aria-hidden />}
  </View>;
}

const RADAR = 22;
const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 34, paddingLeft: 6, paddingRight: 8, borderRadius: 17,
    backgroundColor: stan.surface, boxShadow: shadow.card },
  radar: { width: RADAR, height: RADAR, borderRadius: RADAR / 2, alignItems: 'center', justifyContent: 'center',
    backgroundColor: stan.tint },
  radarDone: { backgroundColor: palette.mintLight },
  ring: { position: 'absolute', width: RADAR, height: RADAR, borderRadius: RADAR / 2, borderWidth: 1.5, borderColor: stan.accent },
  text: { fontSize: 12, fontFamily: font.bold, color: stan.ink, fontVariant: ['tabular-nums'] },
  faces: { flexDirection: 'row' },
  face: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: stan.surface, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center', backgroundColor: stan.surface },
  stacked: { marginLeft: -8 },
});
