import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { stan } from './theme';

/**
 * A soft pool of indigo light for the globe to sit in, so it reads as lit rather than drawn on paper.
 * Fills its parent and takes no touches; put it behind the globe.
 */
export function GlobeGlow({ strength = 1, color = stan.accent }: { strength?: number; color?: string }) {
  return <View pointerEvents="none" style={StyleSheet.absoluteFill} aria-hidden>
    <Svg width="100%" height="100%">
      <Defs>
        <RadialGradient id="globe-glow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={color} stopOpacity={0.2 * strength} />
          <Stop offset="0.45" stopColor={color} stopOpacity={0.09 * strength} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#globe-glow)" />
    </Svg>
  </View>;
}
