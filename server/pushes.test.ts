import { expect, test } from 'bun:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { notify, sendQueuedPushes } from './pushes';

const queue = (data: unknown, error: unknown = null) => ({ rpc: async () => ({ data, error }) }) as unknown as SupabaseClient;

test('queued pushes go to Expo with the path the app opens', async () => {
  const sent: unknown[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(init.body as string));
    return new Response('{}');
  }) as unknown as typeof fetch;
  const admin = queue([{ token: 'ExponentPushToken[parth]', title: 'Leon just joined @nicktarmo’s Inspo Group',
    body: 'You’re both in it now. Open Meet to say hi.', path: '/meet' }]);

  expect(await sendQueuedPushes(admin, fetchImpl)).toBe(1);
  expect(sent).toEqual([[{ to: 'ExponentPushToken[parth]', title: 'Leon just joined @nicktarmo’s Inspo Group',
    body: 'You’re both in it now. Open Meet to say hi.', sound: 'default', data: { path: '/meet' } }]]);
});

test('an empty queue sends nothing, and an unreadable one fails', async () => {
  const fetchImpl = (async () => { throw new Error('unexpected send'); }) as unknown as typeof fetch;
  expect(await sendQueuedPushes(queue([]), fetchImpl)).toBe(0);
  expect(sendQueuedPushes(queue(null, { code: '42501' }), fetchImpl)).rejects.toThrow('push queue');
});

test('a notification is queued for each person, for the app and for their phone', async () => {
  const calls: unknown[] = [];
  const admin = { rpc: async (name: string, args: unknown) => { calls.push([name, args]); return { data: null, error: null }; } } as unknown as SupabaseClient;
  expect(await notify(admin, ['parth', 'leon'], 'Parth wants to meet you', 'Open Meet to watch the Montage Pitch they sent you.', '/meet')).toBe(true);
  expect(calls).toEqual([['sc_notify', { p_users: ['parth', 'leon'], p_title: 'Parth wants to meet you',
    p_body: 'Open Meet to watch the Montage Pitch they sent you.', p_path: '/meet' }]]);
  expect(await notify(admin, [], 'Nobody', 'Nothing', '/meet')).toBe(false);
  expect(await notify(queue(null, { code: '42501' }), ['parth'], 'Refused', 'Not queued', '/meet')).toBe(false);
});
