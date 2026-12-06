import type { ExpoWebGLRenderingContext } from 'expo-gl';

export type GlContext = WebGL2RenderingContext & Partial<Pick<ExpoWebGLRenderingContext, 'endFrameEXP' | 'flushEXP'>>;
export type GlSurfaceProps = {
  onContext: (context: GlContext | null) => void;
};
