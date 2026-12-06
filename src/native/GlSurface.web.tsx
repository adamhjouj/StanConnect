import { useEffect, useEffectEvent, useRef } from 'react';
import type { GlSurfaceProps } from './GlSurface.types';

export function GlSurface({ onContext }: GlSurfaceProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const notify = useEffectEvent(onContext);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    function start() {
      if (!canvas) return;
      const scale = Math.min(window.devicePixelRatio || 1, 1.75);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
      notify(canvas.getContext('webgl2', { alpha: true, antialias: true }));
    }
    function lost(event: Event) {
      event.preventDefault();
      notify(null);
    }
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', start);
    start();
    return () => {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', start);
    };
  }, []);

  return <canvas ref={ref} aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />;
}
