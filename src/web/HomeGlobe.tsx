import { Asset } from 'expo-asset';
import { useEffect, useRef } from 'react';

const poster = Asset.fromModule(require('../globe/globe-poster.webp')).uri;

export function HomeGlobe() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('webgl2', { alpha: true, antialias: true });
    if (!element || !context) return;
    let active = true;
    let dispose = () => { context.getExtension('WEBGL_lose_context')?.loseContext(); };
    void import('./home-globe-renderer').then(({ mountHomeGlobe }) => {
      if (active) dispose = mountHomeGlobe(element, context);
    }).catch(() => { if (active) dispose(); });
    return () => { active = false; dispose(); };
  }, []);

  return <div className="instagram-welcome__globe" role="img" aria-label="See-through globe around the Stan logo, with illustrative connections from Toronto">
    <canvas className="home-globe__canvas" ref={canvas} aria-hidden />
    <img className="home-globe__poster" src={poster} alt="" width={680} height={680} fetchPriority="high" />
  </div>;
}
