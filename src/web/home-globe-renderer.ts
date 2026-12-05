import { WebGLRenderer } from 'three';
import { createGlobeScene } from '../globe/scene';

export function mountHomeGlobe(canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0, 0);
  renderer.debug.onShaderError = () => { throw new Error('The globe shaders could not be loaded.'); };
  const globe = createGlobeScene();
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  let previous: number | undefined;
  let contextLost = false;
  let inViewport = true;
  let pixelRatioLimit = 1.75;
  let slowFrames = 0;
  const pointers = new Map<number, { x: number; y: number }>();

  function stop() {
    window.cancelAnimationFrame(frame);
    previous = undefined;
  }

  function draw(now: number) {
    const frameTime = previous === undefined ? 0 : now - previous;
    previous = now;
    globe.advance(Math.min(frameTime / 1000, 0.05));
    if (canvas.width > canvas.clientWidth) {
      slowFrames = frameTime > 24 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames >= 50) {
        pixelRatioLimit = 1;
        sync();
        return;
      }
    }
    try {
      renderer.render(globe.scene, globe.camera);
      canvas.dataset.rendered = 'true';
      if (!motion.matches) frame = window.requestAnimationFrame(draw);
    } catch {
      delete canvas.dataset.rendered;
      stop();
    }
  }

  function sync() {
    stop();
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height || !inViewport || contextLost || document.hidden) return;
    const ratio = Math.min(window.devicePixelRatio || 1, pixelRatioLimit);
    renderer.setSize(Math.round(width * ratio), Math.round(height * ratio), false);
    globe.resize(canvas.width, canvas.height);
    frame = window.requestAnimationFrame(draw);
  }

  function onPointerDown(event: PointerEvent) {
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    globe.hold(true);
  }
  function onPointerMove(event: PointerEvent) {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    // Each finger carries its share, so two moving together drag as one.
    const side = Math.min(canvas.clientWidth, canvas.clientHeight) * pointers.size;
    globe.drag((event.clientX - last.x) / side, (event.clientY - last.y) / side);
    // A finger swinging around another rolls the globe, to set it straight again.
    for (const [id, other] of pointers) {
      if (id === event.pointerId) continue;
      globe.twist(Math.atan2(event.clientY - other.y, event.clientX - other.x) - Math.atan2(last.y - other.y, last.x - other.x));
      break;
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // Reduced motion stops the loop, so draw the drag frame by frame.
    if (motion.matches) {
      stop();
      frame = window.requestAnimationFrame(draw);
    }
  }
  function onPointerRelease(event: PointerEvent) {
    pointers.delete(event.pointerId);
    if (!pointers.size) globe.hold(false);
  }

  function onContextLost(event: Event) {
    event.preventDefault();
    contextLost = true;
    delete canvas.dataset.rendered;
    stop();
  }
  function onContextRestored() {
    contextLost = false;
    sync();
  }

  const sizeObserver = new ResizeObserver(sync);
  sizeObserver.observe(canvas);
  const viewportObserver = new IntersectionObserver(([entry]) => {
    inViewport = entry.isIntersecting;
    sync();
  });
  viewportObserver.observe(canvas);
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('lostpointercapture', onPointerRelease);
  sync();

  return () => {
    stop();
    sizeObserver.disconnect();
    viewportObserver.disconnect();
    motion.removeEventListener('change', sync);
    document.removeEventListener('visibilitychange', sync);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('lostpointercapture', onPointerRelease);
    delete canvas.dataset.rendered;
    globe.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
