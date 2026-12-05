import { expect, test } from 'bun:test';
import { createGlobeScene, TORONTO } from '../globe/scene';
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
