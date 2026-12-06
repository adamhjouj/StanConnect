import type { SupabaseClient } from '@supabase/supabase-js';

type Queued = { token: string; title: string; body: string; path: string };

/**
 * Queues a notification for each person. The app shows it as a banner and under the bell on Profile, and the queue
 * sends it as a push to phones that registered for them. False when it couldn't be queued.
 */
export async function notify(admin: SupabaseClient, users: string[], title: string, body: string, path: string) {
  if (!users.length) return false;
  try {
    const { error } = await admin.rpc('sc_notify', { p_users: users, p_title: title, p_body: body, p_path: path });
    return !error;
  } catch {
    return false;
  }
}

/** Sends the pushes the database queued, such as "Leon just joined @nicktarmo’s Inspo Group", through Expo. */
export async function sendQueuedPushes(admin: SupabaseClient, fetchImpl: typeof fetch = fetch) {
  const { data, error } = await admin.rpc('sc_push_take', { p_limit: 100 });
  if (error) throw new Error('The push queue could not be read.');
  const messages = (data as Queued[] ?? []).map(({ token, title, body, path }) =>
    ({ to: token, title, body, sound: 'default', data: { path } }));
  if (!messages.length) return 0;
  const response = await fetchImpl('https://exp.host/--/api/v2/push/send', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(messages), signal: AbortSignal.timeout(8_000),
  });
  await response.body?.cancel();
  return messages.length;
}

/** Checks the queue every few seconds. A failed round is dropped: these pushes are only worth sending right away. */
export function startPushQueue(admin: SupabaseClient, every = 3_000) {
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    sendQueuedPushes(admin).catch(() => {}).finally(() => { busy = false; });
  }, every);
  return () => clearInterval(timer);
}
