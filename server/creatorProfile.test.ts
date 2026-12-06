import { expect, test } from 'bun:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { creatorProfile, creatorProfilePrompt, parseCreatorProfile } from './creatorProfile';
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
