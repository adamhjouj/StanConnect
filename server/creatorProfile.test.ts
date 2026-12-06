import { expect, test } from 'bun:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { type CreatorCache, createCreatorCache, creatorProfile, creatorProfilePrompt, KNOWN_CREATOR_MS, parseCreatorProfile } from './creatorProfile';
import type { stanleyRequest } from './stanley/ask';

test('a creator profile keeps what Stanley could say and drops a place that is not one', () => {
  const toronto = { name: 'Toronto, Canada', lat: 43.65, lng: -79.38 };
  expect(parseCreatorProfile('```json\n{"name":"Nick","about":"Builds Stan.","place":{"name":"Toronto, Canada","lat":43.65,"lng":-79.38}}\n```'))
    .toEqual({ name: 'Nick', about: 'Builds Stan.', place: toronto });
  expect(parseCreatorProfile('{"name":null,"about":"Makes videos.","place":{"name":"Nowhere","lat":999,"lng":0}}')).toEqual({ name: null, about: 'Makes videos.', place: null });
  expect(parseCreatorProfile('{"name":null,"about":null,"place":null}')).toBeNull();
  expect(parseCreatorProfile('I could not find them.')).toBeNull();
  expect(creatorProfilePrompt('nicktarmo')).toContain('https://www.instagram.com/nicktarmo/');
});

test('Stanley is asked once about a creator, and his answer is kept for everyone', async () => {
  let row: Record<string, unknown> | null = null;
  const query = (result: () => unknown) => {
    const chain: Record<string, unknown> = {};
    for (const name of ['select', 'eq', 'match', 'in']) chain[name] = () => chain;
    chain.maybeSingle = async () => ({ data: result(), error: null });
    chain.single = chain.maybeSingle;
    chain.then = (done: (value: unknown) => unknown) => Promise.resolve({ data: result(), error: null }).then(done);
    return chain;
  };
  const admin = { from: () => ({
    select: () => query(() => row),
    upsert: (value: Record<string, unknown>) => { row = { ...value }; return query(() => row); },
    update: (value: Record<string, unknown>) => { row = { ...row, ...value }; return query(() => row); },
  }) } as unknown as SupabaseClient;
  const prompts: string[] = [];
  let answer: string | undefined;
  const ask = (async (_connection: unknown, id: string, prompt?: string) => {
    if (prompt) prompts.push(prompt);
    if (!prompts.length) return { ok: false, httpStatus: 404, job: { error: 'not_found' } };
    return { ok: true, httpStatus: 200, job: answer ? { id, status: 'completed', answer } : { id, status: 'pending' } };
  }) as unknown as typeof stanleyRequest;
  const lookup = async () => 'https://scontent.cdninstagram.com/nick.jpg';
  const connection = { apiKey: 'key' };
  expect(await creatorProfile(admin, undefined, 'leon', 'nicktarmo', lookup, ask)).toEqual({ status: 'unavailable' });
  expect(await creatorProfile(admin, connection, 'leon', 'nicktarmo', lookup, ask)).toEqual({ status: 'pending' });
  expect(await creatorProfile(admin, connection, 'leon', 'nicktarmo', lookup, ask)).toEqual({ status: 'pending' });
  answer = '{"name":"Nick Tarmo","about":"Builds Stan and films it.","place":null}';
  const ready = { status: 'ready' as const, profile: { handle: 'nicktarmo', name: 'Nick Tarmo', about: 'Builds Stan and films it.', place: null,
    avatar: 'https://scontent.cdninstagram.com/nick.jpg' } };
  expect(await creatorProfile(admin, connection, 'leon', 'nicktarmo', lookup, ask)).toEqual(ready);
  // Another member adding the same creator gets the kept answer, with no Stanley at all.
  expect(await creatorProfile(admin, undefined, 'parth', 'nicktarmo', lookup, ask)).toEqual(ready);
  expect(prompts).toHaveLength(1);
});

test('once Stanley has looked a creator up, the cache answers in half a second with no database or Stanley', async () => {
  const kept = new Map<string, string>();
  // The hosted Worker's side of the cache, as server/hosted/worker.ts serves it.
  const cache = createCreatorCache('http://creator-cache.internal', (async (input: URL, init?: RequestInit) => {
    const handle = input.pathname.split('/').pop()!;
    if (init?.method === 'PUT') { kept.set(handle, init.body as string); return new Response(null, { status: 204 }); }
    const profile = kept.get(handle);
    return profile ? new Response(profile) : new Response(null, { status: 404 });
  }) as typeof fetch)!;
  const profile = { name: 'Nick Tarmo', about: 'Builds Stan and films it.', place: { name: 'Toronto, Canada', lat: 43.65, lng: -79.38 } };
  let reads = 0;
  const row = { status: 'ready', ...profile, requested_at: new Date().toISOString() };
  const chain: Record<string, unknown> = { select: () => chain, eq: () => chain, maybeSingle: async () => { reads += 1; return { data: row, error: null }; } };
  const admin = { from: () => chain } as unknown as SupabaseClient;
  const ask = (async () => { throw new Error('Stanley is not asked about a creator he knows.'); }) as unknown as typeof stanleyRequest;
  // A slow photo lookup is not waited for: the app loads the photo by handle instead.
  const lookup = () => new Promise<string>(resolve => setTimeout(() => resolve('https://scontent.cdninstagram.com/nick.jpg'), 2_000));
  const ready = { status: 'ready' as const, profile: { handle: 'nicktarmo', ...profile, avatar: null } };

  // Known only to the database, from before the cache: it is answered and copied into the cache.
  let started = performance.now();
  expect(await creatorProfile(admin, undefined, 'parth', 'nicktarmo', lookup, ask, cache)).toEqual(ready);
  expect(performance.now() - started).toBeGreaterThanOrEqual(KNOWN_CREATOR_MS - 5);
  expect(JSON.parse(kept.get('nicktarmo')!)).toEqual(profile);
  expect(reads).toBe(1);

  started = performance.now();
  expect(await creatorProfile(admin, undefined, 'leon', 'nicktarmo', lookup, ask, cache)).toEqual(ready);
  const took = performance.now() - started;
  expect(took).toBeGreaterThanOrEqual(KNOWN_CREATOR_MS - 5);
  expect(took).toBeLessThan(KNOWN_CREATOR_MS + 250);
  expect(reads).toBe(1);
});

test('a cache that fails falls back to the database', async () => {
  const cache: CreatorCache = { get: async () => { throw new Error('down'); }, put: async () => { throw new Error('down'); } };
  const row = { status: 'ready', name: 'Nick Tarmo', about: null, place: null, requested_at: new Date().toISOString() };
  const chain: Record<string, unknown> = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: row, error: null }) };
  const admin = { from: () => chain } as unknown as SupabaseClient;
  const lookup = async () => 'https://scontent.cdninstagram.com/nick.jpg';
  expect(await creatorProfile(admin, undefined, 'leon', 'nicktarmo', lookup, undefined, cache)).toEqual({ status: 'ready',
    profile: { handle: 'nicktarmo', name: 'Nick Tarmo', about: null, place: null, avatar: 'https://scontent.cdninstagram.com/nick.jpg' } });
});
