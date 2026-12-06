import { GlSurface } from './GlSurface';
import type { GlContext } from './GlSurface.types';
import { useEffect, useEffectEvent, useState } from 'react';
import { AccessibilityInfo, AppState, Image, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture, useRotationGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import { WebGLRenderer } from 'three';
import { createGlobeScene, type GlobeLook, type GlobeScene } from '../globe/scene';
import { Globe } from '../ui/glyphs';

const poster = require('../globe/globe-poster.webp');

/** A Three renderer that draws over a clear background. */
export function createRenderer(gl: GlContext) {
  // The browser provides a canvas. Three only needs sizing and event methods on Expo GL.
  const nativeCanvas = {
    width: gl.drawingBufferWidth,
    height: gl.drawingBufferHeight,
    style: {},
    addEventListener() {},
    removeEventListener() {},
  } as unknown as HTMLCanvasElement;
  const canvas = gl.endFrameEXP ? nativeCanvas : gl.canvas;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('The native drawing surface is incomplete.');
  }
  const renderer = new WebGLRenderer({ canvas, context: gl, alpha: true });
  renderer.setClearColor(0, 0);
  renderer.debug.onShaderError = () => { throw new Error('The scene shaders could not be loaded.'); };
  renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight, false);
  return renderer;
}

function createGlobe(gl: GlContext, spinRate?: number, look?: GlobeLook) {
  const renderer = createRenderer(gl);
  const globe = createGlobeScene(spinRate, look);
  globe.resize(gl.drawingBufferWidth, gl.drawingBufferHeight);
  let presented = false;

  return {
    scene: globe,
    draw(delta: number, count?: number, still?: boolean) {
      globe.advance(delta, count, still);
      renderer.render(globe.scene, globe.camera);
      gl.flush();
      const first = !presented;
      if (first) {
        // Validate the first draw after Three has queued its setup and shader commands.
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE || gl.getError() !== gl.NO_ERROR) {
          throw new Error('The native globe could not draw its first frame.');
        }
        presented = true;
      }
      gl.endFrameEXP?.();
      gl.flushEXP?.();
      return first;
    },
    dispose() {
      globe.dispose();
      renderer.dispose();
    },
  };
}

type GlobeProps = {
  count?: number;
  size: number;
  height?: number;
  /** Keeps drawing under reduced motion, for flights the person starts. */
  animate?: boolean;
  /** Stops drawing, for a tab that is out of view. */
  paused?: boolean;
  /** Radians a second; the scene's default when unset. */
  spinRate?: number;
  /** Its colours, for the surface it sits on; the white page's when unset. */
  look?: GlobeLook;
  onScene?: (scene: GlobeScene) => void;
  onFrame?: (scene: GlobeScene) => void;
};

export function ConnectionGlobe({ count, size, height = size, animate = false, paused = false, spinRate, look, onScene, onFrame }: GlobeProps) {
  const [globe, setGlobe] = useState<ReturnType<typeof createGlobe>>();
  const [failed, setFailed] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(true);
  const [active, setActive] = useState(AppState.currentState !== 'background');
  const [panning, setPanning] = useState(false);
  const [twisting, setTwisting] = useState(false);
  const dragging = panning || twisting;
  // Swipes in any direction tumble the globe.
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 8,
    onActivate: () => setPanning(true),
    onUpdate: ({ changeX, changeY }) => globe?.scene.drag(changeX / Math.min(size, height), changeY / Math.min(size, height)),
    onFinalize: () => setPanning(false),
  });
  // Two fingers turning roll it, to set it straight again.
  const twist = useRotationGesture({
    runOnJS: true,
    onActivate: () => setTwisting(true),
    onUpdate: ({ rotationChange }) => globe?.scene.twist(rotationChange),
    onFinalize: () => setTwisting(false),
  });
  const gesture = useSimultaneousGestures(pan, twist);
  // Spinning waits until both gestures have let go, so lifting one of two fingers keeps the globe in hand.
  useEffect(() => { globe?.scene.hold(dragging); }, [globe, dragging]);
  // A drag redraws even when reduced motion has stopped the spin.
  const moving = active && !paused && (dragging || animate || !reduceMotion);
  const framed = useEffectEvent((scene: GlobeScene) => onFrame?.(scene));

  function onContext(context: GlContext | null) {
    setRendered(false);
    if (!context) {
      setGlobe(undefined);
      return;
    }
    setFailed(false);
    try {
      const created = createGlobe(context, spinRate, look);
      setGlobe(created);
      onScene?.(created.scene);
    }
    catch (error) { console.warn('Connection globe could not initialize.', error); setFailed(true); }
  }

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduceMotion(value); });
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    const lifecycle = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => { mounted = false; motion.remove(); lifecycle.remove(); };
  }, []);
  useEffect(() => () => globe?.dispose(), [globe]);
  useEffect(() => {
    if (!globe || failed) return;
    let previous = performance.now();
    const draw = () => {
      const now = performance.now();
      try {
        if (globe.draw(Math.min((now - previous) / 1000, 0.1), count, reduceMotion)) setRendered(true);
        framed(globe.scene);
      }
      catch (error) { console.warn('Connection globe could not render.', error); setFailed(true); }
      previous = now;
    };
    // Drawn on the display's own clock, one frame per refresh, rather than on a timer that drifts against it.
    let pending = 0;
    const loop = () => {
      draw();
      if (moving) pending = requestAnimationFrame(loop);
    };
    pending = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(pending);
  }, [count, failed, globe, moving, reduceMotion]);
  return <GestureDetector gesture={gesture}><View collapsable={false} aria-hidden style={{ width: size, height, alignItems: 'center', justifyContent: 'center' }}>
    {/* The poster is drawn in the white page's colours, so a globe with its own look starts from its glow instead. */}
    {(!rendered || failed) && (count === undefined
      ? !look && <Image source={poster} resizeMode="contain" style={styles.poster} />
      : <Globe aria-hidden size={Math.min(size, height) * 0.56} color="#8d93d6" />)}
    {!failed && <GlSurface key={`${size}x${height}`} onContext={onContext} />}
  </View></GestureDetector>;
}

const styles = StyleSheet.create({ poster: { position: 'absolute', width: '100%', height: '100%' } });
