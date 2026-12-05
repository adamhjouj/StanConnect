import { select } from 'd3-selection';
import { zoom, zoomIdentity } from 'd3-zoom';
import { useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { zoomRange, type Camera, type ViewportProps } from './camera';

export function useMapInsets() {
  return { top: 0, left: 0, right: 0, bottom: 0 };
}

export function WebViewport({ camera, anchor, world, children }: ViewportProps) {
  const windowRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const controls = useRef<Camera>(null);
  const position = useRef(zoomIdentity);
  const { x, y } = anchor;
  const { x: centerX, y: centerY } = world.center;

  useLayoutEffect(() => {
    const scene = sceneRef.current;
    const element = windowRef.current;
    if (!scene || !element) return;
    const viewport = select(element);
    const movement = zoom<HTMLDivElement, unknown>()
      .scaleExtent(zoomRange)
      .on('zoom', ({ transform }) => {
        position.current = transform;
        scene.style.transform = `translate(${x + transform.x}px, ${y + transform.y}px) scale(${transform.k}) translate(${-centerX}px, ${-centerY}px)`;
      });
    viewport.call(movement).call(movement.transform, position.current);

    controls.current = {
      reset: () => { viewport.call(movement.transform, zoomIdentity); },
      zoom: (factor) => { viewport.call(movement.scaleBy, factor, [0, 0]); },
      focus: (point) => {
        const scale = position.current.k;
        viewport.call(movement.transform, zoomIdentity.scale(scale).translate(centerX - point.x, centerY - point.y));
      },
    };
    return () => { viewport.on('.zoom', null); };
  }, [centerX, centerY, x, y]);

  useImperativeHandle(camera, () => ({
    reset: () => controls.current?.reset(),
    zoom: (factor) => controls.current?.zoom(factor),
    focus: (point) => controls.current?.focus(point),
  }), []);

  return <div ref={windowRef} className="web-viewport" aria-label="Interactive network graph"
    style={{ position: 'absolute', inset: 0, overflow: 'hidden', touchAction: 'none', userSelect: 'none', cursor: 'grab' }}>
    <div ref={sceneRef} style={{ position: 'absolute', width: world.width, height: world.height, transformOrigin: '0 0' }}>
      {children}
    </div>
  </div>;
}
