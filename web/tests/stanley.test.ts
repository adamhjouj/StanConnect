import { expect, test } from 'bun:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { creatorMap, inspoSuggestions, parseCreatorMatches } from '../../server/creatorMap';
import { createInstagramAvatarLookup } from '../../server/instagramAvatar';
import { createStanleyCache } from '../../server/stanleyCache';
import { creatorPlacement } from '../../server/placement';
import { placementInput } from '../lib/contracts/placement';
import { profileInputSchema } from '../lib/contracts/member';
import { enrichProfile } from '../lib/contracts/stanley';
import { parseProfileDraft } from '../../server/stanleyChat';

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

test('placement joins the picked Inspo Groups in one database call, with no Stanley request', async () => {
  const actor = crypto.randomUUID();
  const calls: unknown[] = [];
  const admin = { async rpc(name: string, args: unknown) {
    calls.push([name, args]);
    return { data: { status: (args as { p_inspirations?: string[] }).p_inspirations ? 'joined' : 'ready' } };
  } } as unknown as SupabaseClient;
  expect(await creatorPlacement(admin, actor)).toEqual({ status: 'ready' });
  expect(await creatorPlacement(admin, actor, ['tech.creator', 'other.creator'])).toEqual({ status: 'joined' });
  expect(calls).toEqual([
    ['sc_placement', { p_user: actor }],
    ['sc_placement', { p_user: actor, p_inspirations: ['tech.creator', 'other.creator'] }],
  ]);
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

test('suggestions Stanley found once come back from the Stanley cache on every run-through, whatever was picked', async () => {
  const actor = crypto.randomUUID();
  const lookup = async (username: string) => `https://scontent.cdninstagram.com/${username}.jpg`;
  const creator = (handle: string) => ({ handle, name: null, reason: 'Builds apps on camera.', topics: [] });
  const shown = (...handles: string[]) => ({ status: 'ready' as const, suggestions: handles.map(handle => ({ ...creator(handle), avatar: `https://scontent.cdninstagram.com/${handle}.jpg` })) });
  const map = { lane: null, avatar: null, matches: [creator('first.page')] };
  const admin = { rpc: async () => ({ data: { status: 'ready', handle: 'student.builds', result: map } }) } as unknown as SupabaseClient;
  const prompts: string[] = [];
  const answers = [[creator('second.page'), creator('also.second')], [creator('third.page')]];
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    if (request.method === 'GET') return Response.json({ error: 'not_found' }, { status: 404 });
    prompts.push((await request.json()).prompt);
    return Response.json({ id: request.headers.get('Idempotency-Key'), status: 'completed',
      answer: JSON.stringify({ lane: null, matches: answers.shift() }) });
  } });
  const kept = new Map<string, string>();
  const cache = createStanleyCache('http://stanley-cache.internal', (async (input: URL, init?: RequestInit) => {
    const key = decodeURIComponent(input.pathname.slice('/kv/'.length));
    if (init?.method === 'PUT') { kept.set(key, init.body as string); return new Response(null, { status: 204 }); }
    return kept.has(key) ? new Response(kept.get(key)) : new Response(null, { status: 404 });
  }) as typeof fetch);
  const page = (exclude: string[]) => inspoSuggestions(admin, { apiKey: 'test', baseUrl: server.url.origin }, actor,
    'student.builds', crypto.randomUUID(), exclude, lookup, cache);
  try {
    expect(await page(['first.page'])).toEqual(shown('second.page', 'also.second'));
    expect(prompts).toHaveLength(1);
    expect([...kept.keys()]).toEqual(['suggestions:student.builds']);

    // A second run-through, with a creator typed in this time: the same page, from the cache, in half a second.
    const started = Date.now();
    expect(await page(['first.page', 'typed.in'])).toEqual(shown('second.page', 'also.second'));
    expect(Date.now() - started).toBeGreaterThanOrEqual(490);
    expect(prompts).toHaveLength(1);

    // Once the pool has nothing new, Stanley is asked, and what he finds joins it.
    expect(await page(['first.page', 'second.page', 'also.second'])).toEqual(shown('third.page'));
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain('Do not suggest any of these accounts: @first.page, @second.page, @also.second.');
    expect(await page(['first.page', 'second.page'])).toEqual(shown('also.second', 'third.page'));
    expect(prompts).toHaveLength(2);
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
    displayName: 'Parth', bio: 'I make tech explainers.', city: ' Montreal ', stage: 'rocket', nicheTags: ['Tech', 'tech', 'x'.repeat(41), 7],
    formatTags: ['Short video'], strengthTags: 'editing',
  }) + '\n```');
  expect(draft).toEqual({ displayName: 'Parth', bio: 'I make tech explainers.', city: 'Montreal', stage: null, nicheTags: ['tech'],
    formatTags: ['short video'], strengthTags: [], needTags: [] });
  expect(parseProfileDraft('not json')).toBeNull();
  const links = ['https://parth.example'];
  const me = { userId: crypto.randomUUID(), instagramHandle: 'parth', profile: { version: 3, displayName: 'Parth J', bio: '', city: '', timezone: 'America/Toronto',
    links, nicheTags: [], formatTags: ['reels'], stage: null, strengthTags: [], needTags: [], cardShare: true }, settings: null } as const;
  const result = enrichProfile(me as never, draft!);
  expect(result?.filled).toEqual(['bio', 'city', 'niches']);
  expect(result?.input).toMatchObject({ expectedVersion: 3, displayName: 'Parth J', bio: 'I make tech explainers.', city: 'Montreal',
    links, nicheTags: ['tech'], formatTags: ['reels'], cardShare: true, aiConsent: false });
  expect(profileInputSchema.safeParse(result?.input).success).toBe(true);
  expect(enrichProfile(me as never, { ...draft!, bio: null, city: null, nicheTags: [] })).toBeNull();
  expect(enrichProfile({ ...me, profile: null } as never, draft!)?.input).toMatchObject({
    links: ['https://www.instagram.com/parth/'], cardShare: false, aiConsent: false, pairEvidenceConsent: false });
});
