import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, AppState, Image, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { WebGLRenderer } from 'three';
import { createGlobeScene } from '../globe/scene';
import { Globe } from '../ui/icons';

const poster = require('../globe/globe-poster.webp');

function createGlobe(gl: ExpoWebGLRenderingContext) {
  // Three needs a canvas for sizing and context events. GLView owns the native surface.
  const canvas = {
    width: gl.drawingBufferWidth,
    height: gl.drawingBufferHeight,
    style: {},
    addEventListener() {},
    removeEventListener() {},
  } as unknown as HTMLCanvasElement;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('The native globe surface is incomplete.');
  }
  const renderer = new WebGLRenderer({ canvas, context: gl, alpha: true });
  renderer.setClearColor(0, 0);
  renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight, false);
  const globe = createGlobeScene();
  globe.resize(gl.drawingBufferWidth, gl.drawingBufferHeight);
  let presented = false;

  return {
    hold: globe.hold,
    drag: globe.drag,
    draw(delta: number, count?: number) {
      globe.advance(delta, count);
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
      gl.endFrameEXP();
      gl.flushEXP();
      return first;
    },
    dispose() {
      globe.dispose();
      renderer.dispose();
    },
  };
}

export function ConnectionGlobe({ count, size }: { count?: number; size: number }) {
  const [globe, setGlobe] = useState<ReturnType<typeof createGlobe>>();
  const [failed, setFailed] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(true);
  const [active, setActive] = useState(AppState.currentState !== 'background');
  const [dragging, setDragging] = useState(false);
  // Horizontal swipes turn the globe; vertical ones still scroll the page.
  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-8, 8],
    failOffsetY: [-12, 12],
    onActivate: () => { globe?.hold(true); setDragging(true); },
    onUpdate: ({ changeX }) => globe?.drag(changeX / size),
    onFinalize: () => { globe?.hold(false); setDragging(false); },
  });
  // A drag redraws even when reduced motion has stopped the spin.
  const moving = active && (dragging || !reduceMotion);

  function onContextCreate(context: ExpoWebGLRenderingContext) {
    setRendered(false);
    try { setGlobe(createGlobe(context)); }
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
        if (globe.draw(Math.min((now - previous) / 1000, 0.1), count)) setRendered(true);
      }
      catch (error) { console.warn('Connection globe could not render.', error); setFailed(true); }
      previous = now;
    };
    const initialFrame = requestAnimationFrame(draw);
    const timer = moving ? setInterval(draw, 1000 / 30) : undefined;
    return () => {
      cancelAnimationFrame(initialFrame);
      if (timer !== undefined) clearInterval(timer);
    };
  }, [count, failed, globe, moving]);
  return <GestureDetector gesture={pan}><View collapsable={false} aria-hidden style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    {(!rendered || failed) && (count === undefined
      ? <Image source={poster} resizeMode="contain" style={styles.poster} />
      : <Globe aria-hidden size={size * 0.56} color="#8d93d6" strokeWidth={0.55} />)}
    {!failed && <GLView key={size} collapsable={false} style={StyleSheet.absoluteFill} onContextCreate={onContextCreate} />}
  </View></GestureDetector>;
}

const styles = StyleSheet.create({ poster: { position: 'absolute', width: '100%', height: '100%' } });
