import { expect, test } from 'bun:test';
import { apiConfig, boundedJson, createApi } from '../../server/api';
import { citedSocialProfiles } from '../../server/contactSocials';
import { formatInvite, gatewayFailure, gatewayRoute, idempotencyKey } from '../lib/contracts/gateway';

const member = '10000000-0000-4000-8000-000000000001';
const requestKey = '10000000-0000-4000-8000-000000000002';
const app = 'http://localhost:8081';
const url = (path: string) => new URL(path, app);

test('bounds methods, IDs, queries and strict request shapes', () => {
  const messages = '/api/matches/' + member + '/messages';
  const preview = '/api/curator/rounds/' + member + '/preview';
  expect(gatewayRoute('GET', url(messages + '?limit=50')).validate(null)).toEqual({ limit: 50 });
  expect(() => gatewayRoute('GET', url(messages + '?limit=51')).validate(null)).toThrow();
  expect(() => gatewayRoute('GET', url(messages + '?limit=10&limit=20'))).toThrow();
  expect(() => gatewayRoute('GET', url('/api/matches/not-a-uuid'))).toThrow();
  expect(() => gatewayRoute('PATCH', url('/api/me/profile'))).toThrow();
  expect(() => gatewayRoute('POST', url('/api/me/summary')).validate({ prompt: 'custom prompt' })).toThrow();
  expect(() => gatewayRoute('POST', url(preview)).validate({ evaluationAt: '2099-01-01T01:00:00Z' })).toThrow();
  expect(gatewayRoute('POST', url(preview)).readOnly).toBe(true);
  expect(gatewayRoute('POST', url('/api/invites/inspect')).readOnly).toBe(true);
  // Profile › More › Montage reads your latest montage, and polls a cut it started, both with GET.
  expect(() => gatewayRoute('GET', url('/api/meet/montage'))).not.toThrow();
  expect(() => gatewayRoute('GET', url('/api/meet/montage/' + member))).not.toThrow();
  expect(idempotencyKey(requestKey)).toBe(requestKey);
  expect(() => idempotencyKey(null)).toThrow();
});

test('contact lookup accepts only a name and returns only cited, canonical profile links', () => {
  const route = gatewayRoute('POST', url('/api/me/contact-socials'));
  expect(route.validate({ name: '  Renée O’Connor  ' })).toEqual({ name: 'Renée O’Connor' });
  expect(() => route.validate({ name: 'Renée O’Connor', email: 'renee@example.test' })).toThrow();
  expect(() => route.validate({ name: 'renee@example.test' })).toThrow();
  expect(() => route.validate({ name: '+1 555 555 1234' })).toThrow();

  const citedUrls = [
    'https://www.instagram.com/Renee.Art/?utm_source=test',
    'https://instagram.com/renee.art/',
    'https://www.instagram.com/p/somepost/',
    'https://instagram.com@other.example.test/renee.art',
    'https://twitter.com/renee_art',
    'https://www.youtube.com/watch?v=123',
  ];
  expect(citedSocialProfiles([{ type: 'message', id: 'msg_1', role: 'assistant', status: 'completed', content: [{
    type: 'output_text', text: 'Uncited account: https://www.tiktok.com/@renee.art',
    annotations: citedUrls.map(url => ({ type: 'url_citation', url, title: 'Example result', start_index: 0, end_index: 16 })),
  }] }])).toEqual([
    { platform: 'Instagram', account: 'renee.art', url: 'https://instagram.com/renee.art' },
    { platform: 'X', account: 'renee_art', url: 'https://x.com/renee_art' },
  ]);
});

test('HTTP responses expose a canonical invite link once and generic failures', () => {
  const token = 'a'.repeat(64);
  const data = formatInvite({ id: member, link: '/invite/' + token, token }, app);
  expect(data).toEqual({ id: member, link: app + '/invite/' + token });
  expect(formatInvite({ id: member, link: 'https://example.test/path/another' }, app).link).toBeNull();
  expect(formatInvite({ inviteId: member, linkReissueRequired: true }, app).link).toBeNull();
  expect(gatewayFailure({ code: 'P0001', message: 'invitation_invalid' }).status).toBe(410);
  expect(gatewayFailure({ code: 'XX000', message: 'private input goes here' }).message).not.toContain('private input');
});

test('streamed JSON rejects malformed, non-JSON and oversized bodies', async () => {
  const make = (body: string, type = 'application/json') => new Request(url('/api/me/summary'), {
    method: 'POST', headers: { 'Content-Type': type }, body,
  });
  expect(await boundedJson(make('{"value":"café"}'))).toEqual({ value: 'café' });
  await expect(boundedJson(make('invalid'))).rejects.toMatchObject({ code: 'invalid_input' });
  await expect(boundedJson(make('{"value":1}', 'text/plain'))).rejects.toMatchObject({ code: 'invalid_input' });
  await expect(boundedJson(make(JSON.stringify({ value: 'a'.repeat(16_384) })))).rejects.toMatchObject({ code: 'invalid_input' });
});

test('network activity uses only the authenticated member’s contact and inspiration edges', async () => {
  const kinds: string[] = [];
  const backend = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(request) {
    const target = new URL(request.url);
    if (target.pathname === '/auth/v1/user') {
      return Response.json({ id: member, email: 'creator@example.test', email_confirmed_at: '2026-12-05T10:00:00Z' });
    }
    if (target.pathname === '/rest/v1/rpc/sc_api') return Response.json({ data: { userId: member } });
    expect(target.pathname).toBe('/rest/v1/connection_edges');
    expect(target.searchParams.get('user_id')).toBe(`eq.${member}`);
    kinds.push(target.searchParams.get('kind') ?? '');
    return Response.json([]);
  } });
  try {
    const handle = createApi(apiConfig({ APP_BASE_URL: app, EXPO_PUBLIC_SUPABASE_URL: backend.url.origin,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'public-test-key', SUPABASE_SECRET_KEY: 'service-test-key' }));
    const headers = { Authorization: 'Bearer one.two.three' };
    const path = '/api/me/network-activity';
    expect((await handle(new Request(url(path)))).status).toBe(401);
    expect((await handle(new Request(url(path + '?userId=' + requestKey), { headers }))).status).toBe(422);
    const response = await handle(new Request(url(path), { headers }));
    expect(await response.json()).toEqual({ data: { status: 'unconfigured', videos: [] } });
    expect(kinds.sort()).toEqual(['eq.contact', 'eq.inspo']);
  } finally {
    backend.stop(true);
  }
});

test('Bun HTTP gateway checks origin and Supabase verified identity before a user-session RPC', async () => {
  const calls: string[] = [];
  let onboarding: unknown;
  const backend = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(request) {
    const path = new URL(request.url).pathname;
    const auth = request.headers.get('Authorization');
    calls.push(path);
    if (path === '/auth/v1/user') {
      if (auth !== 'Bearer one.two.three') return Response.json({ message: 'No active session', code: 'session_not_found' }, { status: 403 });
      return Response.json({ id: member, email: 'creator@example.test', email_confirmed_at: '2026-12-05T10:00:00Z',
        user_metadata: { onboarding } });
    }
    expect(auth).toBe('Bearer one.two.three');
    expect(await request.json()).toEqual({ p_method: 'GET', p_path: ['me'], p_body: {} });
    return Response.json({ data: { userId: member } });
  } });
  try {
    const handle = createApi(apiConfig({ APP_BASE_URL: app, EXPO_PUBLIC_SUPABASE_URL: backend.url.origin,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'public-test-key' }));
    const originDenied = await handle(new Request(url('/api/me'), { headers: { Origin: 'https://other.example.test' } }));
    expect(originDenied.status).toBe(403);
    expect(originDenied.headers.has('Access-Control-Allow-Origin')).toBe(false);
    const preflight = await handle(new Request(url('/api/me/summary'), { method: 'OPTIONS',
      headers: { Origin: app, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,idempotency-key' } }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(app);
    expect(calls).toHaveLength(0);
    expect((await handle(new Request(url('/api/me')))).status).toBe(401);
    expect((await handle(new Request(url('/api/me'), { headers: { Authorization: 'Bearer bad.jwt.value' } }))).status).toBe(401);
    const authorized = await handle(new Request(url('/api/me'), { headers: { Origin: app, Authorization: 'Bearer one.two.three' } }));
    expect(authorized.status).toBe(200);
    expect(authorized.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await authorized.json()).toEqual({ data: { userId: member } });
    expect(calls).toEqual(['/auth/v1/user', '/auth/v1/user', '/rest/v1/rpc/sc_api']);
    const readMe = () => handle(new Request(url('/api/me'), { headers: { Authorization: 'Bearer one.two.three' } }));
    onboarding = { step: 'inspirations', inspirations: ['@YourInspo'], curator: true };
    expect(await (await readMe()).json()).toEqual({ data: { userId: member,
      onboarding: { step: 'inspirations', inspirations: ['yourinspo'] } } });
    onboarding = { step: '/curator', inspirations: [] };
    expect(await (await readMe()).json()).toEqual({ data: { userId: member } });
    const avatar = await handle(new Request(url('/api/me/avatar'), { headers: { Authorization: 'Bearer one.two.three' } }));
    expect(await avatar.json()).toEqual({ data: { avatar: null } });
    const lookup = (token?: string) => handle(new Request(url('/api/me/contact-socials'), {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ name: 'Renée O’Connor' }),
    }));
    expect((await lookup()).status).toBe(401);
    const unavailable = await lookup('one.two.three');
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toMatchObject({ error: { code: 'setup_required' } });
    expect(calls.slice(-2)).toEqual(['/auth/v1/user', '/rest/v1/rpc/sc_api']);
  } finally {
    backend.stop(true);
  }
});

test('a Facebook account without an email reaches the database, and an account with neither does not', async () => {
  const users: Record<string, unknown> = {
    'Bearer face.book.member': { id: member, identities: [{ provider: 'facebook', identity_data: { sub: '1000000000000001' } }] },
    'Bearer no.email.member': { id: member, identities: [] },
  };
  let rpcs = 0;
  const backend = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === '/auth/v1/user') return Response.json(users[request.headers.get('Authorization') ?? '']);
    rpcs += 1;
    return Response.json({ data: { userId: member, hasVerifiedEmail: false } });
  } });
  try {
    const handle = createApi(apiConfig({ APP_BASE_URL: app, EXPO_PUBLIC_SUPABASE_URL: backend.url.origin,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'public-test-key' }));
    const facebook = await handle(new Request(url('/api/me'), { headers: { Authorization: 'Bearer face.book.member' } }));
    expect(facebook.status).toBe(200);
    expect(rpcs).toBe(1);
    const neither = await handle(new Request(url('/api/me'), { headers: { Authorization: 'Bearer no.email.member' } }));
    expect(neither.status).toBe(401);
    expect(rpcs).toBe(1);
  } finally {
    backend.stop(true);
  }
});
