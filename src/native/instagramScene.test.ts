import { expect, test } from 'bun:test';
import { createInstagramScene } from './instagramScene';

test('a tap spins the Instagram icon once round and it settles facing forward', () => {
  const icon = createInstagramScene();
  icon.advance(1 / 60, true);
  expect(icon.icon.rotation.y).toBe(0);
  icon.tap();
  let furthest = 0;
  for (let frame = 0; frame < 180; frame += 1) {
    icon.advance(1 / 60, true);
    furthest = Math.max(furthest, icon.icon.rotation.y);
  }
  // It passes a full turn, overshoots by less than a quarter turn, and comes to rest.
  expect(furthest).toBeGreaterThan(Math.PI * 2);
  expect(furthest).toBeLessThan(Math.PI * 2.5);
  expect(icon.icon.rotation.y).toBe(0);
  expect(icon.icon.scale.x).toBeCloseTo(1, 3);
});
