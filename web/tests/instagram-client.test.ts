import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { ApiError } from '../../src/api/errors';
import { createInstagramFlow, instagramCallback, type InstagramStatus } from '../../src/auth/instagramFlow';

const verifier = 'ab'.repeat(32);
const ticket = '42'.repeat(32);
const invitation = '/invite/' + 'cd'.repeat(32);
const webOrigin = 'https://circle.example.test';
const nativeReturn = 'stanconnect://instagram/return';
const providerUrl = 'https://www.instagram.com/oauth/authorize';
const sha256 = async (value: string) => createHash('sha256').update(value, 'ascii').digest('hex');

function fixture(platform: 'native' | 'web' = 'native') {
  const state: { stored: string | null; session: string | null; status: InstagramStatus } = {
    stored: null, session: null, status: { phase: 'idle' },
  };
  const changes: string[] = [];
  const calls: unknown[] = [];
  const deps: Parameters<typeof createInstagramFlow>[0] = {
    platform, sha256,
    read: async () => state.stored,
    write: async value => { state.stored = value; },
    verifier: async () => verifier,
    session: async () => state.session,
    startDeviceSession: async () => { calls.push(['startDeviceSession']); return state.session = 'device-session'; },
    start: async body => { calls.push(['start', body]); return { authorizeUrl: providerUrl }; },
    resolve: async body => { calls.push(['resolve', body]); return { handle: 'verified.creator', tokenHash: null }; },
    link: async (body, session) => { calls.push(['link', body, session]); return { handle: 'verified.creator' }; },
    verifyMagicLink: async hash => { calls.push(['verifyMagicLink', hash]); state.session = 'magic-session'; },
    update: status => { state.status = status; changes.push(status.phase); },
  };
  return { deps, state, changes, calls, create: () => createInstagramFlow(deps) };
}

describe('Instagram returns', () => {
  test('accepts only the expected origin, native route and a single fragment parameter', () => {
    const webReturn = webOrigin + '/instagram/return';
    expect(instagramCallback(`${webReturn}#ticket=${ticket}`, webOrigin)).toEqual({ ticket });
    expect(instagramCallback(`${nativeReturn}#ticket=${ticket}`)).toEqual({ ticket });
    expect(instagramCallback(`${nativeReturn}#error=cancelled`)).toEqual({ error: 'cancelled' });
    expect(instagramCallback(`${webReturn}#error=failed`, webOrigin)).toEqual({ error: 'failed' });
    expect(instagramCallback(`${webReturn}#error=account_selection`, webOrigin)).toEqual({ error: 'account_selection' });
    expect(instagramCallback(`${webReturn}?ticket=${ticket}`, webOrigin)).toEqual({ error: 'failed' });
    expect(instagramCallback(`${webReturn}#ticket=${ticket}&ticket=${ticket}`, webOrigin)).toEqual({ error: 'failed' });
    expect(instagramCallback(`${webReturn}#ticket=${ticket}&other=value`, webOrigin)).toEqual({ error: 'failed' });
    expect(instagramCallback(`https://other.example.test/instagram/return#ticket=${ticket}`, webOrigin)).toBeNull();
    expect(instagramCallback(`stanconnect://invite/return#ticket=${ticket}`)).toBeNull();
  });

  test('only opens the HTTPS Instagram authorization endpoint', async () => {
    const { deps, state, create } = fixture('web');
    const flow = create();
    for (const authorizeUrl of [
      'http://www.instagram.com/oauth/authorize',
      'https://instagram.com/oauth/authorize',
      'https://www.instagram.com.example.test/oauth/authorize',
      'https://person@www.instagram.com/oauth/authorize',
      'https://www.instagram.com:8443/oauth/authorize',
      'https://www.instagram.com/accounts/login',
      'https://www.instagram.com/oauth/authorize#',
      'https://www.instagram.com/oauth/authorize#token',
      'https://www.facebook.com/dialog/oauth?config_id=invalid&response_type=code',
      'https://www.facebook.com.example.test/dialog/oauth?config_id=123&response_type=code',
    ]) {
      deps.start = async () => ({ authorizeUrl });
      expect(await flow.begin(null)).toBeUndefined();
      expect(state.status).toMatchObject({ phase: 'error', returned: false });
      expect(state.stored).toBeNull();
    }
    deps.start = async () => ({ authorizeUrl: providerUrl + '?state=fixture' });
    expect(await flow.begin(null)).toEqual({ authorizeUrl: providerUrl + '?state=fixture', verifier });
    expect(JSON.parse(state.stored!)).toMatchObject({ purpose: 'login', via: 'instagram' });
    // Connecting never opens Instagram's own login. Signing in falls back to Meta's business login.
    expect(await flow.begin(null, 'connect')).toBeUndefined();
    expect(state.status).toMatchObject({ phase: 'error', returned: false, purpose: 'connect' });
    const unified = 'https://www.facebook.com/dialog/oauth?config_id=123&response_type=code';
    deps.start = async () => ({ authorizeUrl: unified });
    expect(await flow.begin(null)).toEqual({ authorizeUrl: unified, verifier });
    expect(JSON.parse(state.stored!)).toMatchObject({ purpose: 'login', via: 'meta' });
    expect(await flow.begin(null, 'connect')).toEqual({ authorizeUrl: unified, verifier });
  });

  test('a connection started in onboarding keeps its purpose through a relaunch and links the signed-in account', async () => {
    const { deps, state, calls, create } = fixture();
    state.session = 'member-session';
    deps.start = async body => { calls.push(['start', body]); return { authorizeUrl: 'https://www.facebook.com/dialog/oauth?config_id=123&response_type=code' }; };
    expect(await create().begin('/onboarding', 'connect')).toMatchObject({ verifier });
    expect(calls).toEqual([['start', { platform: 'native', challenge: await sha256(verifier), purpose: 'connect' }]]);
    expect(JSON.parse(state.stored!)).toMatchObject({ purpose: 'connect', target: '/onboarding' });
    await create().receive({ ticket });
    expect(calls.at(-1)).toEqual(['link', { ticket, verifier }, 'member-session']);
    expect(state.status).toEqual({ phase: 'complete', target: '/onboarding', handle: 'verified.creator', purpose: 'connect', via: 'meta' });
  });

  test('keeps the verifier when Android resumes before it delivers the callback', async () => {
    const { state, calls, create } = fixture();
    const flow = create();
    await flow.begin(invitation);
    await flow.closed(verifier, 'interrupted');
    expect(state.status).toMatchObject({ phase: 'error', message: expect.stringContaining('interrupted') });
    expect(state.stored).toContain(verifier);
    await flow.receive({ ticket });
    expect(calls.at(-1)).toEqual(['link', { ticket, verifier }, 'device-session']);
    expect(state.status).toMatchObject({ phase: 'complete', target: invitation });
  });

  test('starts a device session once for a cold native callback and preserves the invite', async () => {
    const fixtureData = fixture();
    const { state, calls, changes, create } = fixtureData;
    expect(await create().begin(invitation)).toEqual({ authorizeUrl: providerUrl, verifier });
    expect(calls).toEqual([['start', { platform: 'native', challenge: await sha256(verifier), purpose: 'login' }]]);
    const relaunched = create();
    await Promise.all([relaunched.receive({ ticket }), relaunched.receive({ ticket }), relaunched.closed(verifier)]);
    expect(calls.slice(1)).toEqual([['resolve', { ticket, verifier }], ['startDeviceSession'],
      ['link', { ticket, verifier }, 'device-session']]);
    expect(changes.filter(phase => phase === 'complete')).toHaveLength(1);
    expect(state.status).toEqual({ phase: 'complete', target: invitation, handle: 'verified.creator', purpose: 'login', via: 'instagram' });
    expect(state.stored).toBeNull();
  });

  test('scrubs the web callback after saving it and verifies the returned magic-link hash', async () => {
    const { deps, state, calls, create } = fixture('web');
    const flow = create();
    deps.resolve = async body => {
      calls.push(['resolve', body]);
      return { handle: 'linked.creator', tokenHash: 'supabase-hash' };
    };
    await flow.begin(null);
    const cleanupSnapshots: string[] = [];
    await flow.receive({ ticket }, () => {
      if (state.stored) {
        cleanupSnapshots.push(state.stored);
        expect(calls.at(-1)).toEqual(['start', { platform: 'web', challenge: createHash('sha256').update(verifier).digest('hex'), purpose: 'login' }]);
      }
    });
    expect(cleanupSnapshots[0]).toContain(ticket);
    expect(calls.slice(1)).toEqual([['resolve', { ticket, verifier }], ['verifyMagicLink', 'supabase-hash']]);
    expect(state.session).toBe('magic-session');
    expect(state.stored).toBeNull();
  });

  test('links the signed-in account and retries a transient failure without resolving', async () => {
    const { deps, state, calls, create } = fixture('web');
    const link = deps.link;
    deps.link = async () => { throw new ApiError(503, 'unavailable', 'provider credentials must never appear'); };
    const flow = create();
    state.session = 'existing-session';
    await flow.begin('/profile');
    await flow.receive({ ticket });
    expect(state.status).toMatchObject({ phase: 'error', returned: true, retry: true, target: '/profile' });
    expect(state.status).not.toHaveProperty('message', 'provider credentials must never appear');
    expect(state.stored).toContain(ticket);

    deps.link = link;
    await flow.resume(true);
    await flow.receive({ ticket });
    expect(calls.slice(1)).toEqual([['link', { ticket, verifier }, 'existing-session']]);
    expect(state.status.phase).toBe('complete');
    expect(state.stored).toBeNull();
  });

  test('clears cancelled and abandoned attempts without issuing a resolve or link', async () => {
    const { state, calls, create } = fixture('web');
    const flow = create();
    await flow.begin(invitation);
    await flow.receive({ error: 'cancelled' });
    expect(state.status).toMatchObject({ phase: 'error', retry: false, target: invitation });
    expect(state.stored).toBeNull();
    await flow.begin(invitation);
    await flow.closed(verifier);
    expect(state.status).toMatchObject({ phase: 'error', returned: false, retry: false, target: invitation });
    expect(state.stored).toBeNull();
    await flow.receive({ ticket });
    expect(state.status).toMatchObject({ phase: 'error', returned: true, retry: false });
    expect(calls).toHaveLength(2);
  });

  test('a web return that lands in another tab, after a third tab opened the app, still signs in', async () => {
    const { state, calls, create } = fixture('web');
    expect(await create().begin(invitation)).toMatchObject({ verifier });
    // Opening the app elsewhere while someone logs in to Instagram must not cancel the attempt.
    await create().resume(false);
    expect(state.status.phase).toBe('starting');
    expect(state.stored).toContain(verifier);
    await create().receive({ ticket });
    expect(calls.at(-1)).toEqual(['link', { ticket, verifier }, 'device-session']);
    expect(state.status).toMatchObject({ phase: 'complete', target: invitation });
    expect(state.stored).toBeNull();
  });

  test('a Data Use Checkup block offers email sign-in and clears the pending attempt', async () => {
    const { state, calls, create } = fixture();
    const flow = create();
    await flow.begin(null);
    const callback = instagramCallback(`${nativeReturn}#error=data_use_checkup`);
    expect(callback).toEqual({ error: 'data_use_checkup' });
    await flow.receive(callback!);
    expect(state.status).toMatchObject({ phase: 'error', returned: true, retry: false,
      message: 'Instagram sign-in is temporarily unavailable. Sign in with email.' });
    expect(state.stored).toBeNull();
    expect(calls).toHaveLength(1);
  });
});
