import { expect, test } from 'bun:test';
import { groupXp } from '../web/lib/contracts/feed';
import { metresApart, rank, weekStart } from './leaderboard';

test('the week starts Monday 00:00 Toronto time', () => {
  const monday = Date.parse('2026-12-07T00:00:00-05:00');
  expect(weekStart(Date.parse('2026-12-09T15:30:12.500-05:00'))).toBe(monday);
  expect(weekStart(monday)).toBe(monday);
  // Sunday night in Toronto is already Monday in UTC.
  expect(weekStart(Date.parse('2026-12-13T23:59:59-05:00'))).toBe(monday);
});

test('check-ins across the room count as a meetup and ones a few blocks apart do not', () => {
  const cafe = { lat: 43.6532, lng: -79.3832 };
  expect(metresApart(cafe, cafe)).toBe(0);
  expect(metresApart(cafe, { lat: 43.6536, lng: -79.3832 })).toBeLessThan(groupXp.metres);
  expect(metresApart(cafe, { lat: 43.6582, lng: -79.3832 })).toBeGreaterThan(groupXp.metres);
  // Toronto to Montréal is about 504 km.
  expect(Math.round(metresApart(cafe, { lat: 45.5019, lng: -73.5674 }) / 1000)).toBeWithin(500, 508);
});

test('the board sums XP per member, highest first, under their latest name', () => {
  expect(rank([
    { user_id: 'a', name: 'Ada L.', kind: 'post', xp: 10 },
    { user_id: 'b', name: 'Bo', kind: 'meetup', xp: 50 },
    { user_id: 'a', name: 'Ada', kind: 'post', xp: 0 },
    { user_id: 'a', name: 'Ada', kind: 'meetup', xp: 50 },
  ])).toEqual([
    { userId: 'a', name: 'Ada L.', xp: 60, posts: 2, meetups: 1 },
    { userId: 'b', name: 'Bo', xp: 50, posts: 0, meetups: 1 },
  ]);
});
