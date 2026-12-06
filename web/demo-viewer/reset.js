// Takes the demo back to its start from the viewer, as `bun server/demo.ts reset` and the app's Start over do
// (server/demoReset.ts). `sc_operator_demo_reset` clears what Leon did: his Inspo Groups, his Network, the match with
// Parth and their chat, the meetup plan, photo, XP and notifications, on both sides. It keeps what Stanley and Studio
// made, so the next run offers the same contacts (one researched live again) and both Montage Pitches, and it leaves
// Parth's account and Inspo Group alone.
const headers = { 'cache-control': 'private, no-store' };

const digest = value => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));

export async function resetDemo(request, env) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } });
  if (!env.DEMO_RESET_KEY || !env.SUPABASE_SECRET_KEY || !env.SUPABASE_URL || !env.DEMO_RESET_HANDLE) {
    return Response.json({ error: 'setup_required' }, { status: 503, headers });
  }
  const given = /^Bearer (\S{1,200})$/.exec(request.headers.get('Authorization') ?? '')?.[1] ?? '';
  const [expected, supplied] = await Promise.all([digest(env.DEMO_RESET_KEY), digest(given)]);
  if (!crypto.subtle.timingSafeEqual(expected, supplied)) return Response.json({ error: 'unauthorized' }, { status: 401, headers });

  const supabase = async (path, method = 'GET', body) => {
    const response = await fetch(new URL(path, env.SUPABASE_URL), {
      method,
      headers: { apikey: env.SUPABASE_SECRET_KEY, Authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
    return response.json();
  };

  try {
    const reset = await supabase('/rest/v1/rpc/sc_operator_demo_reset', 'POST', { p_handle: env.DEMO_RESET_HANDLE });
    // Onboarding progress lives on the account. Instagram stays connected, so the app reopens on contacts.
    const user = await supabase(`/auth/v1/admin/users/${reset.userId}`);
    await supabase(`/auth/v1/admin/users/${reset.userId}`, 'PUT', {
      user_metadata: { ...user.user_metadata, onboarding: { step: 'contacts', inspirations: [] } },
    });
    console.info('demo_reset', env.DEMO_RESET_HANDLE, reset.live, reset.remembered);
    return Response.json({ handle: env.DEMO_RESET_HANDLE, live: reset.live, remembered: reset.remembered }, { headers });
  } catch (error) {
    console.error('demo_reset_failed', error instanceof Error ? error.message : error);
    return Response.json({ error: 'reset_failed' }, { status: 502, headers });
  }
}
