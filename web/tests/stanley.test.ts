import { expect, test } from 'bun:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { creatorMap, inspoSuggestions, parseCreatorMatches } from '../../server/creatorMap';
import { createInstagramAvatarLookup } from '../../server/instagramAvatar';
import { creatorPlacement, placementChoice } from '../../server/placement';
import { placementInput } from '../lib/contracts/placement';
import { profileInputSchema } from '../lib/contracts/member';
import { enrichProfile } from '../lib/contracts/stanley';
import { parseProfileDraft } from '../../server/stanleyChat';
import { memberStanley } from '../../server/stanley/ask';

test('placement accepts Instagram handles and profile links and normalizes duplicates', () => {
  expect(placementInput.parse({ inspirations: ['@Tech.Creator', 'https://www.instagram.com/tech.creator/', 'maker'] }))
    .toEqual({ inspirations: ['tech.creator', 'maker'] });
  expect(placementInput.safeParse({ inspirations: ['https://example.test/tech.creator'] }).success).toBe(false);
  expect(placementInput.safeParse({ inspirations: ['https://instagr.am/p/a-post/'] }).success).toBe(false);
  expect(placementInput.safeParse({ inspirations: ['creator'], group: 'a-forged-choice' }).success).toBe(false);
  const many = Array.from({ length: 13 }, (_, index) => `creator${index}`);
  expect(placementInput.safeParse({ inspirations: many.slice(0, 12) }).success).toBe(true);
  expect(placementInput.safeParse({ inspirations: many }).success).toBe(false);
});

test('placement resumes the same Stanley request and accepts only an eligible inspiration', async () => {
  const requestId = crypto.randomUUID();
  const job = { status: 'pending' as const, requestId, inspirations: ['tech.creator', 'other.creator'],
    input: { niches: ['tech'], formats: ['short video'], existingGroups: ['tech.creator'] } };
  const requests: string[] = [];
  let answer: string | null = null;
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    const url = new URL(request.url);
    requests.push(request.method + ' ' + url.pathname);
    expect(request.headers.get('authorization')).toBe('Bearer synthetic-test-key');
    expect(request.headers.get('idempotency-key')).toBe(requestId);
    if (request.method === 'POST') {
      const { prompt } = await request.json() as { prompt: string };
      expect(JSON.parse(prompt.split('\n').at(-1)!)).toEqual({
        candidates: ['@tech.creator'], niches: ['tech'], formats: ['short video'],
      });
      return Response.json({ id: requestId, status: 'pending' }, { status: 202 });
    }
    return answer ? Response.json({ id: requestId, status: 'completed', answer, network: 'telegram' })
      : Response.json({ error: 'not_found' }, { status: 404 });
  } });
  const connection = { apiKey: 'synthetic-test-key', baseUrl: server.url.origin };
  try {
    expect(await placementChoice(connection, job)).toBeUndefined();
    answer = '@other.creator';
    expect(await placementChoice(connection, job)).toBeNull();
    answer = '@TECH.CREATOR';
    expect(await placementChoice(connection, job)).toBe('tech.creator');
    expect(requests).toEqual([
      'GET /v1/requests/' + requestId, 'POST /v1/requests',
      'GET /v1/requests/' + requestId, 'GET /v1/requests/' + requestId,
    ]);
  } finally {
    server.stop();
  }
});

test('the same client request key is stable for one actor and distinct across actors', async () => {
  const ids: string[] = [];
  const admin = { async rpc(_name: string, args: { p_request: string }) {
    ids.push(args.p_request);
    return { data: { status: 'ready' } };
  } } as unknown as SupabaseClient;
  const connection = { apiKey: 'synthetic-test-key' };
  const attempt = { requestId: crypto.randomUUID(), inspirations: ['tech.creator'] };
  const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
  await creatorPlacement(admin, connection, first, attempt);
  await creatorPlacement(admin, connection, first, attempt);
  await creatorPlacement(admin, connection, second, attempt);
  expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(ids[1]).toBe(ids[0]);
  expect(ids[2]).not.toBe(ids[0]);
});

test('the creator map keeps Stanley’s order, excludes self and duplicates, and rejects invalid handles', () => {
  const match = { handle: '@Ouckah', name: 'Aidan Ouckama', reason: 'Both make candid software engineering videos.', topics: ['Interview prep'] };
  const answer = { lane: 'Student-to-software-engineer videos.', matches: [
    match, { ...match, handle: 'ouckah' }, { ...match, handle: 'parth_jairam.exe' }, { ...match, handle: 'aarohi.inframe' },
  ] };
  expect(parseCreatorMatches('```json\n' + JSON.stringify(answer) + '\n```', 'parth_jairam.exe')?.matches.map(item => item.handle))
    .toEqual(['ouckah', 'aarohi.inframe']);
  expect(parseCreatorMatches(JSON.stringify({ ...answer, matches: [{ ...match, handle: 'https://example.com' }] }), 'parth_jairam.exe')).toBeNull();
});

test('the creator map polls a reserved Stanley request and reuses its persisted result', async () => {
  const actor = crypto.randomUUID();
  const requestId = crypto.randomUUID();
  const handle = 'student.builds';
  const match = { handle: 'another.builder', name: 'Another Builder', reason: 'Both explain software projects.', topics: ['Coding'] };
  const answer = { lane: 'Student-to-software-engineer videos.', matches: [match] };
  const lookup = async (username: string) => `https://scontent.cdninstagram.com/v/t51.2885-19/${username}.jpg`;
  let result: unknown;
  let posted = false;
  const admin = { async rpc(method: string, args: Record<string, unknown>) {
    expect(args.p_user).toBe(actor);
    if (method === 'sc_creator_map_finish') {
      expect(args.p_request).toBe(requestId);
      result = args.p_result;
    }
    return { data: result ? { status: 'ready', handle, result } : { status: 'pending', handle, requestId } };
  } } as unknown as SupabaseClient;
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    expect(request.headers.get('Idempotency-Key')).toBe(requestId);
    if (request.method === 'POST') {
      expect(posted).toBe(false);
      expect((await request.json()).prompt).toContain(`@${handle}`);
      posted = true;
      return Response.json({ id: requestId, status: 'pending' }, { status: 202 });
    }
    return posted ? Response.json({ id: requestId, status: 'completed', answer: JSON.stringify(answer) })
      : Response.json({ error: 'not_found' }, { status: 404 });
  } });
  const connection = { apiKey: 'test', baseUrl: server.url.origin };
  try {
    expect(await creatorMap(admin, connection, actor, handle, undefined, lookup))
      .toEqual({ status: 'pending', avatar: await lookup(handle) });
    const ready = { status: 'ready' as const, result: {
      ...answer, avatar: await lookup(handle), matches: [{ ...match, avatar: await lookup(match.handle) }],
    } };
    expect(await creatorMap(admin, connection, actor, handle, undefined, lookup)).toEqual(ready);
    expect(result).toEqual({ ...answer, avatar: null });
    server.stop();
    expect(await creatorMap(admin, connection, actor, handle, undefined, lookup)).toEqual(ready);
  } finally {
    server.stop();
  }
});

test('inspo suggestions start from the creator map, then ask Stanley for new creators per page', async () => {
  const actor = crypto.randomUUID();
  const page = crypto.randomUUID();
  const match = { handle: 'another.builder', name: null, reason: 'Builds apps on camera.', topics: [] };
  const lookup = async (username: string) => `https://scontent.cdninstagram.com/${username}.jpg`;
  const map = { lane: null, avatar: null, matches: [match] };
  const admin = { rpc: async () => ({ data: { status: 'ready', handle: 'student.builds', result: map } }) } as unknown as SupabaseClient;
  const prompts: string[] = [];
  let answer = { lane: null, matches: [match, { ...match, handle: 'new.builder' }] };
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    if (request.method === 'GET') return Response.json({ error: 'not_found' }, { status: 404 });
    prompts.push((await request.json()).prompt);
    return Response.json({ id: request.headers.get('Idempotency-Key'), status: 'completed', answer: JSON.stringify(answer) });
  } });
  const connection = { apiKey: 'test', baseUrl: server.url.origin };
  try {
    expect(await inspoSuggestions(admin, connection, actor, 'student.builds', page, [], lookup))
      .toEqual({ status: 'ready', suggestions: [{ ...match, avatar: await lookup(match.handle) }] });
    expect(prompts).toEqual([]);

    const next = await inspoSuggestions(admin, connection, actor, 'student.builds', page, ['another.builder'], lookup);
    expect(next).toEqual({ status: 'ready', suggestions: [{ ...match, handle: 'new.builder', avatar: await lookup('new.builder') }] });
    expect(prompts[0]).toContain('@student.builds');
    expect(prompts[0]).toContain('Do not suggest any of these accounts: @another.builder.');

    answer = { lane: null, matches: [{ ...match, handle: 'https://example.com' }] };
    expect(await inspoSuggestions(admin, connection, actor, 'student.builds', crypto.randomUUID(), ['x'], lookup)).toEqual({ status: 'failed' });
    expect(await inspoSuggestions(admin, undefined, actor, 'student.builds', page, [], lookup)).toEqual({ status: 'unavailable' });
  } finally {
    server.stop();
  }
});

test('the connected profile keeps its avatar when Stanley is unavailable', async () => {
  const avatar = 'https://scontent.cdninstagram.com/profile.jpg';
  expect(await creatorMap(null, undefined, crypto.randomUUID(), 'Maker', undefined, async handle => {
    expect(handle).toBe('maker');
    return avatar;
  })).toEqual({ status: 'unavailable', avatar });
});

test('avatar lookup uses the requested public Instagram handle and shares concurrent reads', async () => {
  const avatar = 'https://scontent.cdninstagram.com/v/t51.2885-19/photo.jpg?cache=1&signature=2';
  const calls: string[] = [];
  const request = Object.assign(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    calls.push(url.href);
    const owner = url.pathname === '/maker/' ? url.href : 'https://www.instagram.com/someone.else/';
    return new Response(`<html><head><meta property="og:url" content="${owner}"><meta content="${avatar.replace('&', '&amp;')}" property="og:image"></head></html>`,
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }, { preconnect: fetch.preconnect });
  const lookup = createInstagramAvatarLookup(undefined, request);
  expect(await Promise.all([lookup('maker'), lookup('maker')])).toEqual([avatar, avatar]);
  expect(await lookup('maker')).toBe(avatar);
  expect(await lookup('mismatch')).toBeNull();
  expect(await lookup('../maker')).toBeNull();
  expect(calls).toEqual(['https://www.instagram.com/maker/', 'https://www.instagram.com/mismatch/']);
});

test('the avatar lookup accepts canonical profile pages and rejects inconsistent metadata', async () => {
  const avatar = 'https://scontent.cdninstagram.com/profile.jpg';
  const request = Object.assign(async (input: RequestInfo | URL) => {
    const url = String(input);
    const ogUrl = url.endsWith('/conflict/')
      ? '<meta property="og:url" content="https://www.instagram.com/accounts/login/">' : '';
    return new Response(`<head><link rel="canonical" href="${url}">${ogUrl}<meta name="twitter:image" content="${avatar}"></head>`,
      { headers: { 'Content-Type': 'text/html' } });
  }, { preconnect: fetch.preconnect });
  const lookup = createInstagramAvatarLookup(undefined, request);
  expect(await lookup('maker')).toBe(avatar);
  expect(await lookup('conflict')).toBeNull();
});

test('Stanley profile drafts fill only empty profile fields', () => {
  const draft = parseProfileDraft('```json\n' + JSON.stringify({
    displayName: 'Parth', bio: 'I make tech explainers.', stage: 'rocket', nicheTags: ['Tech', 'tech', 'x'.repeat(41), 7],
    formatTags: ['Short video'], strengthTags: 'editing',
  }) + '\n```');
  expect(draft).toEqual({ displayName: 'Parth', bio: 'I make tech explainers.', stage: null, nicheTags: ['tech'],
    formatTags: ['short video'], strengthTags: [], needTags: [] });
  expect(parseProfileDraft('not json')).toBeNull();
  const me = { userId: crypto.randomUUID(), profile: { version: 3, displayName: 'Parth J', bio: '', city: '', timezone: 'America/Toronto',
    links: [], nicheTags: [], formatTags: ['reels'], stage: null, strengthTags: [], needTags: [], cardShare: true }, settings: null } as never;
  const result = enrichProfile(me, draft!, 'Montreal');
  expect(result?.filled).toEqual(['bio', 'city', 'niches']);
  expect(result?.input).toMatchObject({ expectedVersion: 3, displayName: 'Parth J', bio: 'I make tech explainers.', city: 'Montreal',
    nicheTags: ['tech'], formatTags: ['reels'], cardShare: true, aiConsent: false });
  expect(profileInputSchema.safeParse(result?.input).success).toBe(true);
  expect(enrichProfile(me, { ...draft!, bio: null, nicheTags: [] }, null)).toBeNull();
});

test('a chosen Stanley channel is used only by the Instagram handles that own it', () => {
  const channels = { telegram: { apiKey: 'tg', baseUrl: 'https://tg.example', owners: ['leonsilicon'] } };
  expect(memberStanley(channels, 'telegram', 'LeonSilicon')).toEqual({ apiKey: 'tg', baseUrl: 'https://tg.example' });
  expect(memberStanley(channels, 'telegram', 'someone.else')).toBeUndefined();
  expect(memberStanley(channels, 'telegram', null)).toBeUndefined();
  expect(memberStanley(channels, 'whatsapp', 'leonsilicon')).toBeUndefined();
  expect(memberStanley(channels, 'owners', 'leonsilicon')).toBeUndefined();
});
