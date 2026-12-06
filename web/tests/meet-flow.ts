// The Meet flow against a real local database: a member joins an Inspo Group, the member already in it is shown them,
// both ask to meet, heart the same spot, post their meetup photo and top the group's leaderboard, and a reset takes
// the newcomer back to the start. Run `supabase --workdir web start`, then `bun run test:meet-flow`.
// It talks to nothing outside this machine: Brave, Expo push and Stanley are answered here.
import { createClient } from '@supabase/supabase-js';
import { SQL } from 'bun';
import { createApi, apiConfig } from '../../server/api';
import { createConnections } from '../../server/connections';
import { resetDemo } from '../../server/demoReset';
import type { ContactEdges } from '../lib/contracts/contacts';
import type { GroupLeaderboard } from '../lib/contracts/feed';
import type { Meet, MeetChat, MeetSelfie } from '../lib/contracts/meet';

// The keys every local Supabase starts with.
const url = Bun.env.EXPO_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:58321';
const anon = Bun.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const secret = Bun.env.SUPABASE_SECRET_KEY ?? 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) throw new Error('This writes test accounts. Point it at a local Supabase.');
const sql = new SQL({ url: Bun.env.PGURL ?? 'postgres://postgres:postgres@127.0.0.1:58322/postgres', max: 1 });

const run = crypto.randomUUID().slice(0, 8);
const group = `nick${run}`;
const pushes: { title: string; body: string; data: { path: string } }[] = [];
const realFetch = fetch;
globalThis.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
  const target = String(input instanceof Request ? input.url : input);
  if (target.startsWith('https://api.search.brave.com/')) {
    return Response.json({ results: [{ thumbnail: { src: `https://imgs.search.brave.com/${encodeURIComponent(new URL(target).searchParams.get('q') ?? '')}` } }] });
  }
  if (target.startsWith('https://exp.host/')) {
    pushes.push(...JSON.parse(String(init?.body)));
    return Response.json({ data: [] });
  }
  return realFetch(input, init);
}, { preconnect: realFetch.preconnect });

const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const api = createApi(apiConfig({ APP_BASE_URL: 'http://localhost:8081', EXPO_PUBLIC_SUPABASE_URL: url,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: anon, SUPABASE_SECRET_KEY: secret, BRAVE_SEARCH_API_KEY: 'local', STANCONNECT_DEMO_RESET: '1' }));

function check(condition: unknown, what: string): asserts condition {
  if (!condition) throw new Error(`Failed: ${what}`);
  console.log(`ok  ${what}`);
}
const until = async <T>(read: () => Promise<T>, done: (value: T) => boolean, what: string) => {
  for (let tries = 0; tries < 40; tries += 1) {
    const value = await read();
    if (done(value)) return value;
    await Bun.sleep(250);
  }
  throw new Error(`Timed out: ${what}`);
};

async function account(name: string, handle: string) {
  const email = `${handle}@example.test`;
  const made = await admin.auth.admin.createUser({ email, password: `pw-${run}-${handle}`, email_confirm: true });
  if (made.error) throw made.error;
  const session = await createClient(url, anon, { auth: { persistSession: false } }).auth.signInWithPassword({ email, password: `pw-${run}-${handle}` });
  if (session.error) throw session.error;
  const id = made.data.user.id;
  const call = async <T>(path: string, method = 'GET', body?: unknown): Promise<T> => {
    const response = await api(new Request(`http://api.test/api${path}`, { method,
      headers: { Authorization: `Bearer ${session.data.session.access_token}`, 'Idempotency-Key': crypto.randomUUID(), 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) }));
    const reply = await response.json() as { data?: T; error?: { code: string } };
    if (!response.ok) throw new Error(`${method} ${path} answered ${response.status} ${reply.error?.code}`);
    return reply.data as T;
  };
  // Linking the handle is what signing in with Instagram does. It applies a setup that was waiting for it.
  const link = () => sql`insert into sc_instagram_private.identities (instagram_id, user_id, handle, verified_at)
    values (${String(1e15 + Math.floor(Math.random() * 1e15))}, ${id}, ${handle}, now())`;
  return { id, name, handle, call, link };
}

try {
  if (!(await sql`select 1 from public.circles where active`).length) {
    await sql`insert into public.circles (name, city, timezone, active) values ('Toronto', 'Toronto', 'America/Toronto', true)`;
  }
  const leon = await account('Leon Test', `leon${run}`);
  const parth = await account('Parth Test', `parth${run}`);

  // Parth is set up before he signs in, as `provision:members` does, and is in the group first.
  const tags = { stage: 'established', nicheTags: ['tech'], formatTags: ['short video'], strengthTags: ['editing'], needTags: ['collaborators'] };
  await admin.rpc('sc_operator_provision_member', { p_handle: parth.handle, p_home_group: group, p_follows: [],
    p_profile: { displayName: parth.name, bio: 'Tech creator.', city: 'Toronto', montageStyle: 'anime', ...tags } }).throwOnError();
  await parth.link();
  await sql`update public.memberships set admitted_at = now() - interval '1 day' where user_id = ${parth.id}`;
  const before = await parth.call<Meet>('/meet');
  check(before.suggested?.length === 0 && before.montageStyle === 'anime', 'Parth is in the group in the look his setup named, with nobody new in it yet');

  // Leon has a profile and Instagram, and has not picked his Inspo Groups.
  await sql`insert into public.creator_cards (user_id, display_name, bio, city, timezone, stage, niche_tags, format_tags, strength_tags, need_tags, card_share)
    values (${leon.id}, ${leon.name}, 'I build things with AI.', 'Toronto', 'America/Toronto', 'building', '{tech}', '{short video}', '{building}', '{collaborators}', true)`;
  await sql`insert into public.creator_settings (user_id, ai_consent, pair_evidence_consent, profile_complete) values (${leon.id}, true, true, true)`;
  await leon.link();

  // Stanley researches two contacts, then remembers them.
  const answers: Record<string, string> = {
    'Ada Lovelace': '{"found":true,"profiles":["https://www.youtube.com/@adalovelace"],"place":{"name":"London, United Kingdom","lat":51.5,"lng":-0.13},"evidence":"Her channel names her."}',
    'Grace Hopper': '{"found":true,"profiles":["https://www.youtube.com/@gracehopper"],"place":{"name":"New York, United States","lat":40.7,"lng":-74},"evidence":"Her channel names her."}',
  };
  const asked: string[] = [];
  let silent = false;
  const connections = createConnections({ admin, lookup: async () => null, breather: 0,
    fetch: Object.assign(async () => new Response('', { status: 200 }), { preconnect: realFetch.preconnect }),
    ask: async (_connection, _id, prompt) => {
      const name = Object.keys(answers).find(item => prompt.includes(item))!;
      asked.push(name);
      return silent ? null : answers[name];
    } });
  const via = { connection: { apiKey: 'local' }, owner: { handle: leon.handle, city: 'Toronto' } };
  const book = [{ id: 'c1', name: 'Ada Lovelace' }, { id: 'c2', name: 'Grace Hopper' }];
  await connections.link(leon.id, book, via, true);
  const researched = await until(() => connections.read(leon.id, via), value => value.done === 2, 'Stanley finishes both contacts');
  check(researched.contacts.every(contact => contact.status === 'ready' && contact.place), 'both contacts are found, each with a city');
  check(asked.length === 2 && researched.remembered?.length === 2, 'Stanley was asked once about each, and remembers both');

  // Leon picks his Inspo Groups. Parth is told, and Meet shows him Leon.
  check((await leon.call<{ status: string }>('/me/placement', 'POST', { inspirations: [group, 'mkbhd'] })).status === 'joined', 'Leon joins his Inspo Groups');
  const queued = await sql`select title, body from sc_push_private.queue where user_id = ${parth.id} and about = ${leon.id}`;
  check(queued.length === 1 && queued[0].title === `${leon.name} just joined @${group}’s Inspo Group`, 'one push is queued for Parth about Leon joining');
  check((await leon.call<Meet>('/meet')).suggested?.length === 0, 'Leon is not shown Parth, who was there first');
  const suggested = await until(() => parth.call<Meet>('/meet'), value => value.suggested?.[0]?.pitch.video !== 'pending', 'Leon’s pitch for Parth is cut');
  check(suggested.suggested?.[0]?.userId === leon.id && suggested.suggested[0].group === group && suggested.badge === 1, 'Meet suggests Leon to Parth, in the group they share');
  check(Boolean(suggested.suggested[0].pitch.ideas?.length), 'the suggestion carries collab ideas');
  check((await sql`select 1 from public.meet_montages where from_handle = ${leon.handle} and to_handle = ${parth.handle}`).length === 1, 'the pitch is kept for the pair');

  // Parth asks to meet, then Leon does.
  const sent = await parth.call<Meet>(`/meet/${leon.id}`, 'PUT', { want: true });
  check(sent.sent.includes(leon.id) && !sent.suggested?.length, 'Parth asked, so Leon is no longer a suggestion');
  check(pushes.length === 0, 'nobody has a push token yet, so nothing was sent');
  check((await leon.call<Meet>('/meet')).received[0]?.userId === parth.id, 'Leon sees Parth’s pitch');
  await leon.call<Meet>(`/meet/${parth.id}`, 'PUT', { want: true });
  const planning = await until(() => leon.call<Meet>('/meet'), value => value.matches[0]?.plan?.status === 'choosing', 'the plan is ready to choose from');
  const plan = planning.matches[0].plan!;
  check(plan.deck.some(spot => spot.name === 'Stan HQ') && plan.times.length > 0, 'the deck holds Stan HQ, and there are times both are free');
  const opening = await leon.call<MeetChat>(`/meet/${parth.id}/messages`);
  check(opening.group === group && opening.messages.length === 2 && opening.messages.every(message => message.authorId === null), 'their chat opens with Stanley, and names the group they share');

  // They talk, pass on a spot, and both heart Stan HQ.
  const said = await leon.call<MeetChat>(`/meet/${parth.id}/messages`, 'POST', { text: 'See you there?' });
  check(said.messages.at(-1)?.authorId === leon.id && (await parth.call<MeetChat>(`/meet/${leon.id}/messages`)).messages.at(-1)?.text === 'See you there?', 'a message reaches the other side');
  for (const who of [leon, parth]) await who.call(`/meet/${who === leon ? parth.id : leon.id}/place`, 'PUT', { name: 'Lazy Barista', vote: 'pass' });
  await leon.call(`/meet/${parth.id}/place`, 'PUT', { name: 'Stan HQ', vote: 'heart' });
  const set = await parth.call<Meet>(`/meet/${leon.id}/place`, 'PUT', { name: 'Stan HQ', vote: 'heart' });
  const agreed = set.matches[0].plan!;
  check(agreed.status === 'planned' && agreed.place?.name === 'Stan HQ' && Date.parse(agreed.startAt ?? '') === Date.parse(plan.times[0]), 'both hearted Stan HQ: it is set, at the first time both are free');
  const confirmed = (await leon.call<MeetChat>(`/meet/${parth.id}/messages`)).messages.at(-1)!;
  check(confirmed.authorId === null && confirmed.text.startsWith('It’s confirmed: Stan HQ'), 'Stanley confirms the spot and time in the chat');

  // The meetup photo becomes a post, and both earn XP.
  const { path } = await leon.call<MeetSelfie>(`/meet/${parth.id}/selfie`, 'POST');
  check((await api(new Request(`http://api.test${path}`))).status === 200, 'the photo page opens');
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9]);
  check((await api(new Request(`http://api.test${path}`, { method: 'POST', body: new Uint8Array([1, 2, 3]) }))).status === 422, 'something that is not a photo is turned away');
  const posted = await api(new Request(`http://api.test${path}`, { method: 'POST', headers: { Origin: 'http://api.test' }, body: jpeg }));
  check(posted.status === 200 && (await posted.json() as { group: string }).group === group, 'the photo posts to the group they share');
  check((await api(new Request(`http://api.test${path}`, { method: 'POST', body: jpeg }))).status === 410, 'the page takes one photo');
  const board = await parth.call<GroupLeaderboard>(`/feed/leaderboard?handle=${group}`);
  check(board.entries[0]?.userId === leon.id && board.entries[0].xp === 60 && board.entries[1]?.userId === parth.id && board.entries[1].xp === 50,
    'Leon and Parth top the group’s leaderboard');
  check(board.entries[0].handle === leon.handle && board.posts[0]?.authorHandle === leon.handle, 'the board knows whose Instagram photo to show');
  const photo = board.posts[0]?.photo;
  check(Boolean(photo) && board.posts[0].text === 'Met up with Parth at Stan HQ.', 'the post names the meetup and carries the photo');
  const shown = await api(new Request(`http://api.test${photo}`));
  check(shown.status === 200 && shown.headers.get('Content-Type') === 'image/jpeg' && (await shown.arrayBuffer()).byteLength === jpeg.byteLength, 'the photo is served back as it was sent');
  check((await leon.call<MeetChat>(`/meet/${parth.id}/messages`)).messages.some(message => message.photo === photo), 'the photo is in their chat too');

  // Reset: Leon starts over, and Parth's side of it is gone too. Stanley researches one contact again and no more.
  check((await leon.call<{ demoReset?: boolean }>('/me')).demoReset === true, 'the API offers the reset');
  const reset = await leon.call<{ live: string | null; remembered: number }>('/me/reset', 'POST');
  check(reset.live === 'Grace Hopper' && reset.remembered === 1, 'the reset marks the contact Stanley researched last for him to research again');
  // Another device gives the same people other contact IDs. What Stanley found is remembered by name, so it still comes back.
  book.forEach((contact, index) => { contact.id = `other-device-${index}`; });
  const after = await parth.call<Meet>('/meet');
  check(!after.matches.length && !after.sent.length && !after.received.length && !after.suggested?.length, 'Parth’s Meet is clear');
  check((await parth.call<GroupLeaderboard>(`/feed/leaderboard?handle=${group}`)).entries.length === 0, 'the leaderboard is clear');
  const me = await admin.auth.admin.getUserById(leon.id);
  check(me.data.user?.user_metadata.onboarding?.step === 'contacts', 'Leon’s onboarding reopens on contacts');
  const again = await connections.link(leon.id, book, via, true) as ContactEdges;
  check(again.contacts.find(contact => contact.name === 'Ada Lovelace')?.status === 'ready' && again.contacts.find(contact => contact.name === 'Grace Hopper')?.status === 'researching',
    'linking the same contacts brings one back at once and sends Stanley after the other');
  await until(() => connections.read(leon.id, via), value => value.done === 2, 'Stanley finishes the one contact');
  check(asked.slice(2).join() === 'Grace Hopper', 'Stanley was asked about that one contact only');
  // The next time round Stanley never answers. The same contact is his to research, and what he found before stands.
  silent = true;
  check((await resetDemo(admin, leon.id)).live === 'Grace Hopper', 'a second reset has him research the same contact');
  await connections.link(leon.id, book, via, true);
  const kept = await until(() => connections.read(leon.id, via), value => value.done === 2, 'the research ends without an answer');
  check(kept.contacts.every(contact => contact.status === 'ready' && contact.place), 'when Stanley does not answer, what he found before is kept');
  silent = false;
  check((await leon.call<{ status: string }>('/me/placement', 'POST', { inspirations: [group] })).status === 'joined', 'Leon joins again');
  const back = await parth.call<Meet>('/meet');
  check(back.suggested?.[0]?.userId === leon.id && back.suggested[0].pitch.video !== 'pending', 'Parth is shown Leon again, with the pitch that was kept');
  await resetDemo(admin, leon.id, '-');
  console.log('\nThe Meet flow works end to end.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await sql.close();
}
// The API keeps timers running.
process.exit();
