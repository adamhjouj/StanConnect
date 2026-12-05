import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { nativeRenderer } from './ConnectionGlobe';
import { createInstagramScene } from './instagramScene';

function createIcon(gl: ExpoWebGLRenderingContext) {
  const renderer = nativeRenderer(gl);
  const icon = createInstagramScene();
  return {
    tap: icon.tap,
    draw(delta: number, still: boolean) {
      icon.advance(delta, still);
      renderer.render(icon.scene, icon.camera);
      gl.endFrameEXP();
    },
    dispose() {
      icon.dispose();
      renderer.dispose();
    },
  };
}

/** Instagram's icon in 3D. It sways on its own, and a tap spins it once round. */
export function InstagramIcon({ size }: { size: number }) {
  const [icon, setIcon] = useState<ReturnType<typeof createIcon>>();
  const [failed, setFailed] = useState(false);
  const still = useReducedMotion();

  useEffect(() => () => icon?.dispose(), [icon]);
  useEffect(() => {
    if (!icon || failed) return;
    let previous = performance.now();
    let frame = 0;
    // ponytail: redraws every frame while the screen is up, even at rest. Draw on demand if this icon moves somewhere long-lived.
    const draw = () => {
      const now = performance.now();
      try { icon.draw(Math.min((now - previous) / 1000, 0.1), still); }
      catch (error) { console.warn('The Instagram icon could not render.', error); setFailed(true); return; }
      previous = now;
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [failed, icon, still]);

  return <Pressable accessibilityRole="button" accessibilityLabel="Instagram icon" accessibilityHint="Spins the icon"
    onPress={() => icon?.tap()} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    {failed ? <FlatIcon size={size * 0.52} /> : <GLView key={size} pointerEvents="none" style={StyleSheet.absoluteFill}
      onContextCreate={gl => {
        try { setIcon(createIcon(gl)); }
        catch (error) { console.warn('The Instagram icon could not start.', error); setFailed(true); }
      }} />}
  </Pressable>;
}

/** The flat icon, for a phone that cannot draw the 3D one. */
function FlatIcon({ size }: { size: number }) {
  const line = { borderWidth: size * 0.055, borderColor: 'white' } as const;
  return <LinearGradient colors={['#f58529', '#dd2a7b', '#8134af', '#515bd4']} locations={[0, 0.28, 0.72, 1]}
    start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }}
    style={{ width: size, height: size, borderRadius: size * 0.225, alignItems: 'center', justifyContent: 'center' }}>
    <View style={[line, { width: size * 0.6, height: size * 0.6, borderRadius: size * 0.165, alignItems: 'center', justifyContent: 'center' }]}>
      <View style={[line, { width: size * 0.305, height: size * 0.305, borderRadius: size }]} />
      <View style={{ position: 'absolute', top: size * 0.07, right: size * 0.07, width: size * 0.075, height: size * 0.075, borderRadius: size, backgroundColor: 'white' }} />
    </View>
  </LinearGradient>;
}
