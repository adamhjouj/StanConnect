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
  let drag: { x: number; y: number } | undefined;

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
    drag = { x: event.clientX, y: event.clientY };
    globe.hold(true);
  }
  function onPointerMove(event: PointerEvent) {
    if (!drag) return;
    const side = Math.min(canvas.clientWidth, canvas.clientHeight);
    globe.drag((event.clientX - drag.x) / side, (event.clientY - drag.y) / side);
    drag = { x: event.clientX, y: event.clientY };
    // Reduced motion stops the loop, so draw the drag frame by frame.
    if (motion.matches) {
      stop();
      frame = window.requestAnimationFrame(draw);
    }
  }
  function onPointerRelease() {
    drag = undefined;
    globe.hold(false);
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
