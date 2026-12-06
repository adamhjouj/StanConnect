import { GLView } from 'expo-gl';
import { StyleSheet } from 'react-native';
import type { GlSurfaceProps } from './GlSurface.types';

export function GlSurface({ onContext }: GlSurfaceProps) {
  return <GLView collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} onContextCreate={onContext} />;
}
