import type { ReactNode, Ref } from 'react';
import type { Point } from './layout';

export type Camera = {
  reset: () => void;
  zoom: (factor: number) => void;
  focus: (point: Point) => void;
  canSelect?: () => boolean;
};

export type ViewportProps = {
  camera: Ref<Camera>;
  anchor: Point;
  world: { width: number; height: number; center: Point };
  children: ReactNode;
};

export const zoomRange: [number, number] = [0.38, 2.75];
