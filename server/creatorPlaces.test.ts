import { describe, expect, test } from 'bun:test';
import { createCreatorPlaces, parseCreatorPlace } from './creatorPlaces';
import type { stanleyRequest } from './stanley/ask';

const connection = { apiKey: 'test-key' };
const toronto = { name: 'Toronto, Canada', lat: 43.65, lng: -79.38 };
const canada = { name: 'Canada', lat: 56.1, lng: -106.3 };

type Reply = Awaited<ReturnType<typeof stanleyRequest>>;
function stanley(replies: Record<string, Reply[]>, calls: string[] = []) {
  return (async (_connection: unknown, id: string, prompt?: string) => {
    calls.push(prompt === undefined ? 'read' : 'ask');
    const key = prompt === undefined ? 'read' : 'ask';
    return replies[key]!.shift()!;
  }) as unknown as typeof stanleyRequest;
}

describe('creator places', () => {
  test('read a city and a region from Stanley’s answer', () => {
    expect(parseCreatorPlace(JSON.stringify({ place: toronto, area: canada }))).toEqual({ place: toronto, area: canada });
    expect(parseCreatorPlace('```json\n{"place":null,"area":{"name":"Canada","lat":56.1,"lng":-106.3}}\n```'))
      .toEqual({ place: null, area: canada });
    // A bad place is dropped rather than failing the answer.
    expect(parseCreatorPlace(JSON.stringify({ place: { name: 'Nowhere', lat: 400, lng: 0 }, area: canada })))
      .toEqual({ place: null, area: canada });
    expect(parseCreatorPlace('not json')).toBeNull();
  });

  test('ask Stanley once, report the creator pending, then return what he found', async () => {
    const calls: string[] = [];
    const places = createCreatorPlaces(stanley({
      read: [
        { ok: false, httpStatus: 404, job: { error: 'not_found' } },
        { ok: true, httpStatus: 200, job: { status: 'completed', answer: JSON.stringify({ place: toronto, area: canada }) } },
      ],
      ask: [{ ok: true, httpStatus: 202, job: { status: 'pending' } }],
    }, calls));
    expect(await places(connection, ['nicktarmo'])).toEqual({ places: {}, pending: ['nicktarmo'] });
    expect(await places(connection, ['nicktarmo'])).toEqual({ places: { nicktarmo: { place: toronto, area: canada } }, pending: [] });
    // Kept: a third read doesn't ask Stanley again.
    expect(await places(connection, ['nicktarmo'])).toEqual({ places: { nicktarmo: { place: toronto, area: canada } }, pending: [] });
    expect(calls).toEqual(['read', 'ask', 'read']);
  });

  test('finish every creator with nothing when Stanley isn’t set up', async () => {
    const places = createCreatorPlaces(stanley({}));
    expect(await places(undefined, ['a', 'b'])).toEqual({ places: { a: { place: null, area: null }, b: { place: null, area: null } }, pending: [] });
  });
});
