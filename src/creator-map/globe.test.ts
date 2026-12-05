import { expect, test } from 'bun:test';
import { createGlobeScene, landMask, TORONTO } from '../globe/scene';
import { clusterPeople, type WebPerson } from './people';

const creator = (handle: string, lng: number, lat: number): WebPerson =>
  ({ id: handle, kind: 'creator', profile: { handle, reason: '', topics: [], place: { name: handle, lng, lat } } });

test('people in one area share a cluster and the unplaced join Toronto', () => {
  const you: WebPerson = { id: 'you', kind: 'you', profile: { handle: 'me' } };
  const clusters = clusterPeople([you, creator('mississauga', -79.64, 43.59), creator('la', -118.24, 34.05),
    creator('fiji', 179.9, -17.7), creator('samoa', -179.9, -17.8)], 4);
  expect(clusters.map(cluster => cluster.people.map(person => person.id)))
    .toEqual([['you', 'mississauga'], ['la'], ['fiji', 'samoa']]);
  expect(clusters[0].place).toEqual(TORONTO);
});

test('focusing flies a place to the middle of the view and spinning resumes from there', () => {
  const globe = createGlobeScene();
  globe.resize(400, 800);
  globe.focus(TORONTO);
  for (let frame = 0; frame < 60; frame++) globe.advance(1 / 30);
  const centered = globe.project(...TORONTO);
  expect(centered.x).toBeCloseTo(0.5, 2);
  expect(centered.y).toBeCloseTo(0.5, 2);
  expect(centered.facing).toBeGreaterThan(0.99);
  const behind = globe.project(TORONTO[0] + 180, -TORONTO[1]);
  expect(behind.facing).toBeLessThan(0);

  globe.focus(null);
  globe.advance(1 / 30);
  expect(globe.project(...TORONTO).x).toBeCloseTo(0.5, 1);
  globe.dispose();
});

test('drags tumble the globe all the way round any way and a flight sets it upright', () => {
  const globe = createGlobeScene(0);
  globe.resize(400, 400);
  const fly = () => { globe.focus(TORONTO); for (let frame = 0; frame < 60; frame++) globe.advance(1 / 30); };
  fly();
  globe.drag(0.05, 0);
  expect(globe.project(...TORONTO).x).toBeGreaterThan(0.5);
  globe.drag(-0.05, 0.05);
  expect(globe.project(...TORONTO).y).toBeGreaterThan(0.5);
  // Focused at 4x zoom, a drag of 4π/3 of the view is half a turn: over the pole to the far side, then back round.
  globe.drag(0, -0.05);
  globe.drag(0, 4 * Math.PI / 3);
  expect(globe.project(...TORONTO).facing).toBeLessThan(-0.99);
  globe.drag(0, 4 * Math.PI / 3);
  expect(globe.project(...TORONTO).facing).toBeGreaterThan(0.99);

  globe.drag(0.3, 0.2);
  fly();
  const centered = globe.project(...TORONTO);
  expect(centered.x).toBeCloseTo(0.5, 2);
  expect(centered.y).toBeCloseTo(0.5, 2);
  globe.dispose();
});

test('the land mask covers land and leaves seas and great lakes clear', () => {
  const mask = landMask();
  const { data, width, height } = mask.image;
  const land = (longitude: number, latitude: number) =>
    data[Math.floor((latitude + 90) / 180 * height) * width + Math.floor((longitude + 180) / 360 * width)] > 0;
  expect([TORONTO, [-60, -85], [20, 0], [100, 60]].map(place => land(place[0], place[1]))).toEqual([true, true, true, true]);
  expect([[-40, 30], [0, 89], [-87.5, 47.7], [180, 0]].map(place => land(place[0], place[1]))).toEqual([false, false, false, false]);
  mask.dispose();
});
