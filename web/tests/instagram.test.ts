import { expect, spyOn, test } from 'bun:test';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { apiConfig, createApi } from '../../server/api';
import { createInstagram, instagramConfig, verifyInstagramAccount } from '../../server/instagram';

const web = 'https://app.example.test';
const callback = 'https://oauth.example.test/api/instagram/callback';
const env = { INSTAGRAM_APP_ID: '1234', INSTAGRAM_APP_SECRET: 'test-secret', INSTAGRAM_REDIRECT_URI: callback };
const metaEnv = { META_APP_ID: '5678', META_APP_SECRET: 'meta-secret', INSTAGRAM_CONFIG_ID: '12345678' };
const config = instagramConfig(env, web)!;
const verifier = '1'.repeat(64);
const ticket = '2'.repeat(64);
const hash = (input: string) => createHash('sha256').update(input, 'ascii').digest('hex');
const owner = '10000000-0000-4000-8000-000000000001';
const other = '10000000-0000-4000-8000-000000000002';
const accountId = '17841402599999991';

test('Meta verifies the account selected by the Instagram token and preserves the Graph ID', async () => {
  for (const wrapped of [true, false]) {
    const calls: string[] = [];
    const account = await verifyInstagramAccount(config, 'signed-code', async (url, init) => {
      calls.push(url.origin + url.pathname);
      expect(init.redirect).toBe('error');
      if (init.method === 'POST') {
        expect(Object.fromEntries(init.body as FormData)).toEqual({ client_id: '1234', client_secret: 'test-secret',
          grant_type: 'authorization_code', redirect_uri: callback, code: 'signed-code' });
        const exchange = { access_token: 'provider-token', user_id: '11111111111111111', username: 'untrusted' };
        return Response.json(wrapped ? { data: [exchange] } : exchange);
      }
      expect(Object.fromEntries(url.searchParams)).toEqual({ fields: 'user_id,username', access_token: 'provider-token' });
      const graph = { id: '11111111111111111', user_id: accountId, username: 'Selected.Creator' };
      return Response.json(wrapped ? { data: [graph] } : graph);
    });
    expect(calls).toEqual(['https://api.instagram.com/oauth/access_token', 'https://graph.instagram.com/v27.0/me']);
    expect(account).toEqual({ id: accountId, handle: 'selected.creator' });
  }
  await expect(verifyInstagramAccount(config, 'signed-code', async (_url, init) => init.method === 'POST'
    ? Response.json({ access_token: 'provider-token' })
    : new Response('{"user_id":17841402599999991,"username":"selected.creator"}'))).rejects.toThrow('Invalid Meta user ID');
});

test('Meta business login has its own app ID and secret, and older settings still read as Meta business login', () => {
  expect(() => instagramConfig({ ...env, META_APP_ID: '5678', INSTAGRAM_CONFIG_ID: '12345678' }, web)).toThrow('together');
  expect(() => instagramConfig({ INSTAGRAM_REDIRECT_URI: callback }, web)).toThrow('INSTAGRAM_CONFIG_ID');
  expect(instagramConfig(env, web)).toMatchObject({ instagram: { appId: '1234' }, meta: undefined });
  expect(instagramConfig({ ...env, ...metaEnv }, web)).toMatchObject({ instagram: { appId: '1234' }, meta: { appId: '5678', configId: '12345678' } });
  expect(instagramConfig({ ...env, INSTAGRAM_CONFIG_ID: '12345678' }, web))
    .toMatchObject({ instagram: undefined, meta: { appId: '1234', appSecret: 'test-secret', configId: '12345678' } });
});

test('without an Instagram app, signing in falls back to Meta business login', async () => {
  const metaOnly = instagramConfig({ ...metaEnv, INSTAGRAM_REDIRECT_URI: callback }, web)!;
  const admin = { async rpc() { return { data: null }; } } as unknown as SupabaseClient;
  const login = new URL((await createInstagram(metaOnly, admin).start({ platform: 'native', challenge: hash(verifier) })).authorizeUrl);
  expect(login.origin + login.pathname).toBe('https://www.facebook.com/dialog/oauth');
  expect(login.searchParams.get('client_id')).toBe('5678');
  expect(login.searchParams.get('state')).toMatch(/^meta\.[0-9a-f]{64}$/);
});

test('signing in always opens Instagram, even when Meta business login is configured for connecting', async () => {
  const both = instagramConfig({ ...env, ...metaEnv }, web)!;
  const states: string[] = [];
  const admin = { async rpc(name: string, args: Record<string, string>) {
    if (name === 'sc_instagram_start') states.push(args.p_state);
    return { data: null };
  } } as unknown as SupabaseClient;
  const instagram = createInstagram(both, admin);
  for (const input of [{ platform: 'native', challenge: hash(verifier) }, { platform: 'web', challenge: hash(verifier), purpose: 'login' }]) {
    const login = new URL((await instagram.start(input)).authorizeUrl);
    expect(login.origin + login.pathname).toBe('https://www.instagram.com/oauth/authorize');
    expect(login.searchParams.get('client_id')).toBe('1234');
    expect(login.searchParams.get('enable_fb_login')).toBe('false');
    expect(login.searchParams.get('config_id')).toBeNull();
    expect(login.searchParams.get('state')).toMatch(/^instagram\.[0-9a-f]{64}$/);
    expect(states.at(-1)).toBe(hash(login.searchParams.get('state')!));
  }
  await expect(createInstagram(config, admin).start({ platform: 'web', challenge: hash(verifier), purpose: 'connect' }))
    .rejects.toMatchObject({ code: 'setup_required' });
});

test('Unified Login verifies one granted Instagram asset without issuing a personal sign-in ticket', async () => {
  const unified = instagramConfig({ ...env, ...metaEnv }, web)!;
  const operations: string[] = [];
  let accounts = [{ id: accountId, username: 'Selected.Creator' }];
  const admin = { async rpc(name: string) {
    operations.push(name);
    return { data: name === 'sc_instagram_claim' ? 'web' : true };
  } } as unknown as SupabaseClient;
  const instagram = createInstagram(unified, admin, {
    async fetchMeta(url, request) {
      expect(url.origin).toBe('https://graph.facebook.com');
      expect(request.redirect).toBe('error');
      if (url.pathname.endsWith('/oauth/access_token')) {
        expect(url.searchParams.get('client_id')).toBe('5678');
        expect(url.searchParams.get('client_secret')).toBe('meta-secret');
        expect(url.searchParams.get('redirect_uri')).toBe(callback);
        expect(url.searchParams.get('code')).toBe('signed-code');
        return Response.json({ access_token: 'asset-token' });
      }
      expect(url.pathname).toMatch(/\/me\/assigned_instagram_accounts$/);
      expect(request.headers).toEqual({ Authorization: 'Bearer asset-token' });
      return Response.json({ data: accounts });
    },
  });
  const start = new URL((await instagram.start({ platform: 'web', challenge: hash(verifier), purpose: 'connect' })).authorizeUrl);
  expect(start.origin + start.pathname).toBe('https://www.facebook.com/dialog/oauth');
  expect(start.searchParams.get('client_id')).toBe('5678');
  expect(start.searchParams.get('prompt')).toBe('login');
  expect(start.searchParams.get('config_id')).toBe('12345678');
  expect(start.searchParams.get('scope')).toBeNull();
  const responseUrl = new URL(callback + '?code=signed-code&state=' + start.searchParams.get('state'));
  const successful = await instagram.callback(new Request(responseUrl), responseUrl, new Headers());
  expect(successful.headers.get('Location')).toMatch(/^https:\/\/app\.example\.test\/instagram\/return#ticket=[a-f0-9]{64}$/);
  expect(operations).toEqual(['sc_instagram_start', 'sc_instagram_claim', 'sc_instagram_issue_asset']);
  // A Meta state relabelled as Instagram's login no longer matches the stored digest.
  const relabelled = new URL(responseUrl);
  expect(start.searchParams.get('state')).toMatch(/^meta\./);
  relabelled.searchParams.set('state', start.searchParams.get('state')!.replace(/^meta\./, 'instagram.'));
  const claims = operations.length;
  expect((await instagram.callback(new Request(relabelled), relabelled, new Headers())).headers.get('Location')).toMatch(/#error=failed$/);
  expect(operations.slice(claims)).toEqual(['sc_instagram_claim']);
  accounts = [...accounts, { id: '23456', username: 'Another.Creator' }];
  const ambiguous = await instagram.callback(new Request(responseUrl), responseUrl, new Headers());
  expect(ambiguous.headers.get('Location')).toBe(web + '/instagram/return#error=account_selection');
  expect(operations.at(-1)).toBe('sc_instagram_claim');
});

test('callbacks consume state once and return a fixed destination on cancellation or success', async () => {
  const states = new Map<string, string>();
  const issued: Record<string, unknown>[] = [];
  let providerCalls = 0;
  const admin = { async rpc(name: string, args: Record<string, string>) {
    if (name === 'sc_instagram_start') {
      expect(args.p_challenge).toBe(hash(verifier));
      states.set(args.p_state, args.p_platform);
    } else if (name === 'sc_instagram_claim') {
      const saved = states.get(args.p_state) ?? null;
      states.delete(args.p_state);
      return { data: saved };
    } else if (name === 'sc_instagram_issue') {
      issued.push(args);
      return { data: true };
    }
    return { data: null };
  } } as unknown as SupabaseClient;
  const instagram = createInstagram(config, admin, {
    async fetchMeta(_url, init) {
      providerCalls++;
      return init.method === 'POST' ? Response.json({ access_token: 'provider-token' })
        : Response.json({ user_id: accountId, username: 'Selected.Creator' });
    },
  });
  const nativeStart = new URL((await instagram.start({ platform: 'native', challenge: hash(verifier) })).authorizeUrl);
  const nativeState = nativeStart.searchParams.get('state')!;
  expect(nativeStart.origin + nativeStart.pathname).toBe('https://www.instagram.com/oauth/authorize');
  expect(Object.fromEntries(nativeStart.searchParams)).toEqual({ client_id: '1234', redirect_uri: callback,
    response_type: 'code', scope: 'instagram_business_basic', state: nativeState, enable_fb_login: 'false' });
  expect(states.has(hash(nativeState))).toBe(true);
  const cancel = new URL(`${callback}?state=${nativeState}&error=access_denied&error_description=private&redirect_uri=https://evil.test`);
  const first = await instagram.callback(new Request(cancel), cancel, new Headers());
  expect(first.headers.get('Location')).toBe('stanconnect://instagram/return#error=cancelled');
  expect((await instagram.callback(new Request(cancel), cancel, new Headers())).headers.get('Location')).toBe(`${web}/instagram/return#error=failed`);
  expect(providerCalls).toBe(0);

  const webStart = new URL((await instagram.start({ platform: 'web', challenge: hash(verifier) })).authorizeUrl);
  const state = webStart.searchParams.get('state');
  const success = new URL(`${callback}?state=${state}&code=signed-code&username=incorrect`);
  const result = await instagram.callback(new Request(success), success, new Headers());
  expect(result.status).toBe(303);
  const handoff = new URL(result.headers.get('Location')!);
  const rawTicket = new URLSearchParams(handoff.hash.slice(1)).get('ticket')!;
  expect(handoff.origin + handoff.pathname + handoff.search).toBe(`${web}/instagram/return`);
  expect(rawTicket).toMatch(/^[a-f0-9]{64}$/);
  expect(issued).toEqual([{ p_state: hash(state!), p_ticket: hash(rawTicket), p_instagram: accountId, p_handle: 'selected.creator' }]);
  expect((await instagram.callback(new Request(success), success, new Headers())).headers.get('Location')).toBe(`${web}/instagram/return#error=failed`);
  expect(providerCalls).toBe(2);
});

test('returns a web connection to its allowlisted preview origin only after claiming the original state', async () => {
  const preview = 'https://preview.example.test:10000';
  const lan = 'http://192.168.1.10:8084';
  const previewConfig = instagramConfig({ ...env, ...metaEnv }, web, [web, preview, lan])!;
  const states = new Set<string>();
  const admin = { async rpc(name: string, args: Record<string, string>) {
    if (name === 'sc_instagram_start') states.add(args.p_state);
    return { data: name === 'sc_instagram_claim' && states.delete(args.p_state) ? 'web' : null };
  } } as unknown as SupabaseClient;
  const instagram = createInstagram(previewConfig, admin);
  const input = { platform: 'web', challenge: hash(verifier), purpose: 'connect' };
  const start = async (origin: string) => new URL((await instagram.start(input, origin)).authorizeUrl).searchParams.get('state')!;
  const cancel = async (state: string) => {
    const url = new URL(`${callback}?state=${state}&error=access_denied`);
    return (await instagram.callback(new Request(url), url, new Headers())).headers.get('Location');
  };

  const state = await start(preview);
  expect(await cancel(state.slice(0, state.lastIndexOf('.')))).toBe(`${web}/instagram/return#error=failed`);
  expect(await cancel(state)).toBe(`${preview}/instagram/return#error=cancelled`);
  expect(await cancel(await start(lan))).toBe(`${web}/instagram/return#error=cancelled`);
});

test('a refused sign-in logs the reason Meta gave and never the code', async () => {
  const admin = { rpc: async (name: string) => ({ data: name === 'sc_instagram_claim' ? 'native' : null }) } as unknown as SupabaseClient;
  const instagram = createInstagram(config, admin, { fetchMeta: async () =>
    Response.json({ error_type: 'OAuthException', code: 400, error_message: 'Insufficient developer role' }, { status: 400 }) });
  const refused = new URL(`${callback}?state=instagram.${'a'.repeat(64)}&code=signed-code`);
  const logged = spyOn(console, 'error').mockImplementation(() => {});
  try {
    const result = await instagram.callback(new Request(refused), refused, new Headers());
    expect(result.headers.get('Location')).toBe('stanconnect://instagram/return#error=failed');
    const output = logged.mock.calls.flat().join(' ');
    expect(output).toContain('Insufficient developer role');
    expect(output).not.toContain('signed-code');
  } finally {
    logged.mockRestore();
  }
});

test('a Meta Data Use Checkup block returns an app outage without issuing a ticket', async () => {
  const operations: string[] = [];
  const admin = { async rpc(name: string) {
    operations.push(name);
    return { data: name === 'sc_instagram_claim' ? 'native' : null };
  } } as unknown as SupabaseClient;
  const instagram = createInstagram(config, admin, {
    async fetchMeta(_url, init) {
      if (init.method === 'POST') return Response.json({ access_token: 'provider-token' });
      return Response.json({ error: { message: 'API access disrupted. Go to the App Dashboard and complete Data Use Checkup.',
        type: 'OAuthException', code: 200, error_subcode: 5258001 } }, { status: 403 });
    },
  });
  const url = new URL(`${callback}?state=instagram.${'a'.repeat(64)}&code=signed-code`);
  const logged = spyOn(console, 'error').mockImplementation(() => {});
  try {
    const result = await instagram.callback(new Request(url), url, new Headers());
    expect(result.headers.get('Location')).toBe('stanconnect://instagram/return#error=data_use_checkup');
    expect(operations).toEqual(['sc_instagram_claim']);
    expect(logged.mock.calls.flat().join(' ')).toContain('Data Use Checkup (5258001)');
  } finally {
    logged.mockRestore();
  }
});

test('a magic link returned for a reassigned email is withheld from the client', async () => {
  const completion: Record<string, unknown>[] = [];
  const email = 'owner@example.test';
  const tokenHash = 'supabase-token-hash';
  let issuedFor = other;
  const admin = {
    async rpc(name: string, args: Record<string, unknown>) {
      expect(args.p_ticket).toBe(hash(ticket));
      expect(args.p_challenge).toBe(hash(verifier));
      if (name === 'sc_instagram_resolve') return { data: { owner, email, lease: 'claim-id', handle: 'creator' } };
      completion.push(args);
      return { data: true };
    },
    auth: { admin: { async generateLink(args: unknown) {
      expect(args).toEqual({ type: 'magiclink', email });
      return { data: { user: { id: issuedFor, email, email_confirmed_at: '2026-12-05T12:00:00Z' },
        properties: { hashed_token: tokenHash, verification_type: 'magiclink' } } };
    } } },
  } as unknown as SupabaseClient;
  const instagram = createInstagram(config, admin);
  await expect(instagram.resolve({ ticket, verifier })).rejects.toMatchObject({ status: 410 });
  expect(completion.map((entry) => entry.p_token_hash)).toEqual([null]);
  issuedFor = owner;
  expect(await instagram.resolve({ ticket, verifier })).toEqual({ handle: 'creator', tokenHash });
  expect(completion.map((entry) => entry.p_token_hash)).toEqual([null, tokenHash]);
});

test('gateway registers Instagram routes, handles preflight and validates the link bearer', async () => {
  const calls: string[] = [];
  const backend = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(request) {
    const path = new URL(request.url).pathname;
    const auth = request.headers.get('Authorization');
    calls.push(path);
    if (path === '/auth/v1/user') {
      expect(auth).toBe('Bearer verified.test.token');
      return Response.json({ id: owner, email: 'creator@example.test', email_confirmed_at: '2026-12-05T12:00:00Z' });
    }
    expect(request.headers.get('apikey')).toBe('service-test-key');
    if (path.endsWith('/sc_instagram_start')) return new Response(null, { status: 204 });
    if (path.endsWith('/sc_instagram_claim')) return Response.json('native');
    expect(await request.json()).toEqual({ p_ticket: hash(ticket), p_challenge: hash(verifier),
      ...(path.endsWith('/sc_instagram_link') ? { p_user: owner } : {}) });
    return Response.json(path.endsWith('/sc_instagram_link') ? 'creator' : { handle: 'creator', tokenHash: null });
  } });
  try {
    const handler = createApi(apiConfig({ ...env, APP_BASE_URL: web, EXPO_PUBLIC_SUPABASE_URL: backend.url.origin,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'public-test-key', SUPABASE_SECRET_KEY: 'service-test-key' }));
    const post = (action: string, body: unknown, authorization?: string) => handler(new Request(`https://oauth.example.test/api/instagram/${action}`, {
      method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Origin: web,
        ...(authorization ? { Authorization: authorization } : {}) },
    }));
    for (const action of ['start', 'resolve', 'link', 'callback']) {
      const preflight = await handler(new Request(`https://oauth.example.test/api/instagram/${action}`, { method: 'OPTIONS',
        headers: { Origin: web, 'Access-Control-Request-Method': action === 'callback' ? 'GET' : 'POST',
          'Access-Control-Request-Headers': 'authorization,content-type' } }));
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(web);
    }
    const wrongHost = await handler(new Request('https://alias.example.test/api/instagram/callback'));
    expect(wrongHost.status).toBe(404);
    const wrongScheme = await handler(new Request(callback.replace('https:', 'http:')));
    expect(wrongScheme.status).toBe(404);
    expect((await post('link', { ticket, verifier })).status).toBe(401);
    expect((await post('start', { platform: 'web', challenge: hash(verifier), returnTo: 'https://evil.test' })).status).toBe(422);
    expect(calls).toEqual([]);

    const start = await post('start', { platform: 'native', challenge: hash(verifier) });
    expect(start.status).toBe(200);
    const state = new URL((await start.json()).data.authorizeUrl).searchParams.get('state');
    const cancelled = await handler(new Request(`${callback.replace('https:', 'http:')}?state=${state}&error=access_denied`, {
      headers: { 'X-Forwarded-Proto': 'https' },
    }));
    expect(cancelled.headers.get('Location')).toBe('stanconnect://instagram/return#error=cancelled');
    expect(cancelled.headers.get('Cache-Control')).toBe('private, no-store');
    expect(cancelled.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(await (await post('resolve', { ticket, verifier })).json()).toEqual({ data: { handle: 'creator', tokenHash: null } });
    expect(await (await post('link', { ticket, verifier }, 'Bearer verified.test.token')).json()).toEqual({ data: { handle: 'creator' } });
    expect(calls).toEqual(['/rest/v1/rpc/sc_instagram_start', '/rest/v1/rpc/sc_instagram_claim',
      '/rest/v1/rpc/sc_instagram_resolve', '/auth/v1/user', '/rest/v1/rpc/sc_instagram_link']);
  } finally {
    backend.stop(true);
  }
});
