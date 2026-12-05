import { forceCollide, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import type { WebPerson } from './people';

export type Point = { x: number; y: number };
type WebNode = { person: WebPerson; x: number; y: number };
type LayoutNode = SimulationNodeDatum & WebNode & { target: Point };

export const nodeSizes = { you: 78, creator: 52, contact: 48 };

function branchPosition(index: number, direction: number, wide: boolean): Point {
  const ring = Math.floor(index / 5);
  const angle = [0, -0.78, 0.78, -1.34, 1.34][index % 5] + (ring % 2 ? 0.18 : 0);
  const radius = (wide ? 176 : 132) + ring * 97;
  const across = Math.sin(angle) * radius * (wide ? 1.12 : 0.93);
  const along = Math.cos(angle) * radius * direction;
  return wide ? { x: along, y: across } : { x: across, y: along };
}

export function layoutWeb(people: WebPerson[], width: number, height: number) {
  const offsets = { creator: 0, contact: 0 };
  const nodes: LayoutNode[] = people.map(person => {
    if (person.kind === 'you') return { person, x: 0, y: 0, target: { x: 0, y: 0 }, fx: 0, fy: 0 };
    const target = branchPosition(offsets[person.kind]++, person.kind === 'creator' ? -1 : 1, width >= 680);
    return { person, ...target, target };
  });
  forceSimulation(nodes).stop()
    .force('horizontal', forceX<LayoutNode>(node => node.target.x).strength(0.28))
    .force('vertical', forceY<LayoutNode>(node => node.target.y).strength(0.28))
    .force('spacing', forceCollide<LayoutNode>(node => node.person.kind === 'you' ? 54 : 42).iterations(4))
    .tick(90);

  const halfWidth = Math.max(width / 2, ...nodes.map(node => Math.abs(node.x) + 90));
  const halfHeight = Math.max(height / 2, ...nodes.map(node => Math.abs(node.y) + 66));
  return {
    width: halfWidth * 2,
    height: halfHeight * 2,
    center: { x: halfWidth, y: halfHeight },
    nodes: nodes.map(({ person, x, y }) => ({ person, x: halfWidth + x, y: halfHeight + y })),
  };
}
