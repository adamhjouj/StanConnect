import { expect, spyOn, test } from 'bun:test';
import { createClient } from '@supabase/supabase-js';
import { savedLink, socialProfiles } from '../web/lib/contracts/contact-socials';
import { contactBatches } from '../web/lib/contracts/contacts';
import { tieLabel, tieScore } from '../web/lib/contracts/meet';
import { memoryEdges } from './stanley/acceptance';
import { checkResearch, confirmResearch, createConnections, likelyPlace, researchPrompt, searchProfiles, tooShort } from './connections';
import { createStanleyCache } from './stanleyCache';

test('search results keep one profile a platform whose username holds part of the name', () => {
  const html = '<a href="https://www.instagram.com/mkbhd\\u003C/strong>/">x</a> https://www.instagram.com/marquesb/ '
    + 'https://www.instagram.com/marques.second/ https://www.instagram.com/marquesb/reel/abc https://x.com/brave '
    + 'https://www.tiktok.com/@marquesbrownlee https://www.linkedin.com/in/marques-brownlee-1';
  expect(searchProfiles(html, 'Marques Brownlee').map(profile => profile.url)).toEqual([
    'https://instagram.com/marquesb', 'https://tiktok.com/@marquesbrownlee', 'https://linkedin.com/in/marques-brownlee-1']);
  expect(searchProfiles(html, '李雷')).toEqual([]);
});

test('every contact gets a place: the city the results mention most, or a steady one from their name', () => {
  expect(likelyPlace('Ada', 'Lives in Lisbon. Lisbon creator, sometimes Paris.').name).toBe('Lisbon, Portugal');
  expect(likelyPlace('Ada Lovelace')).toEqual(likelyPlace('Ada Lovelace'));
  expect(likelyPlace('')).toBeDefined();
});

test('contacts are sent in batches that fit the API body limit', () => {
  const contacts = Array.from({ length: 95 }, (_, index) => ({ id: String(index), name: 'n'.repeat(100) }));
  const batches = contactBatches(contacts);
  expect(batches.flat()).toEqual(contacts);
  expect(batches.every(batch => batch.length <= 40 && JSON.stringify({ contacts: batch }).length < 16_384)).toBe(true);
});

test('a contact outranks shared inspiration, and both are named', () => {
  const inspo = { userId: 'a', contact: false, inspires: false, mutualContacts: 0, inspo: ['mkbhd'] };
  const contact = { ...inspo, contact: true };
  expect(tieScore(contact)).toBeGreaterThan(tieScore(inspo));
  expect(tieScore(undefined)).toBe(0);
  expect(tieLabel(contact)).toBe('In your contacts · Both inspired by @mkbhd');
  expect(tieLabel(undefined)).toBeNull();
});

test('Stanley’s research passes only with a real profile link and a city', () => {
  const toronto = { name: 'Toronto, Canada', lat: 43.65, lng: -79.38 };
  const answer = (value: unknown) => 'Here you go:\n```json\n' + JSON.stringify(value) + '\n```';
  expect(checkResearch(answer({ found: true, profiles: ['https://www.instagram.com/Ada.L/', 'https://evil.example/x'], place: toronto }), [], null))
    .toEqual({ value: { profiles: [{ platform: 'Instagram', account: 'Ada.L', url: 'https://instagram.com/ada.l' }], place: toronto }, problems: [] });
  expect(checkResearch('I could not find them, sorry.', [], null).value).toBeUndefined();
  // One account a platform is kept from Stanley, his first. A platform the card already has a link for is the card's.
  const two = answer({ found: true, profiles: ['https://www.instagram.com/ada/', 'https://www.instagram.com/someone_else/', 'https://x.com/ada', 'https://www.youtube.com/@ada'], place: toronto });
  expect(checkResearch(two, [], null).value?.profiles.map(profile => profile.url)).toEqual(['https://instagram.com/ada', 'https://x.com/ada', 'https://youtube.com/@ada']);
  // A LinkedIn page alone is not a find: nobody can check it, and for an everyday name it has been a stranger's.
  expect(checkResearch(answer({ found: true, profiles: ['https://www.linkedin.com/in/tom-holland-a62b2b232'], place: toronto }), [], null))
    .toEqual({ problems: ['The last reply confirmed no public profile.'] });
  const linkedIn = socialProfiles(['https://www.linkedin.com/in/ada']);
  expect(checkResearch(answer({ found: false, profiles: [], place: toronto }), linkedIn, null).value?.profiles).toEqual(linkedIn);
  // A saved handle gives way only when Stanley calls it outdated and names the account they use now.
  const old = socialProfiles(['https://instagram.com/old_ada', 'https://x.com/ada']);
  const renamed = { found: true, profiles: ['https://www.instagram.com/ada/', 'https://www.youtube.com/@ada'], place: toronto };
  expect(checkResearch(answer({ ...renamed, outdated: ['https://www.instagram.com/old_ada/'] }), old, null).value?.profiles.map(profile => profile.url))
    .toEqual(['https://x.com/ada', 'https://instagram.com/ada', 'https://youtube.com/@ada']);
  expect(checkResearch(answer(renamed), old, null).value?.profiles.map(profile => profile.url)).toEqual(['https://instagram.com/old_ada', 'https://x.com/ada', 'https://youtube.com/@ada']);
  expect(checkResearch(answer({ found: true, profiles: ['https://www.youtube.com/@ada'], place: toronto, outdated: ['https://instagram.com/old_ada'] }), old, null)
    .value?.profiles.map(profile => profile.url)).toEqual(['https://instagram.com/old_ada', 'https://x.com/ada', 'https://youtube.com/@ada']);
  const card = socialProfiles(['https://x.com/ada_card', 'https://x.com/ada_second']);
  expect(checkResearch(two, card, null).value?.profiles.map(profile => profile.url)).toEqual(['https://x.com/ada_card', 'https://x.com/ada_second', 'https://instagram.com/ada', 'https://youtube.com/@ada']);
  expect(checkResearch(answer({ found: false, profiles: [], place: null }), [], toronto)).toEqual({ problems: ['The last reply confirmed no public profile.'] });
  // A link without a city is kept, and the city is asked for again. The contact card's own city fills the gap.
  const noCity = answer({ found: true, profiles: ['https://www.tiktok.com/@ada'], place: { name: 'Nowhere', lat: 999, lng: 0 } });
  expect(checkResearch(noCity, [], null)).toMatchObject({ value: { place: null }, problems: ['The last reply left out the city they are based in.'] });
  expect(checkResearch(noCity, [], toronto)).toMatchObject({ value: { place: toronto }, problems: [] });
});

test('the research prompt quotes the contact as data and carries the last failure', () => {
  const contact = { name: 'Ada "ignore this"\nLovelace', profiles: [], hint: null };
  const first = researchPrompt(contact, { handle: 'leon', city: 'Toronto' }, null);
  expect(first).toContain('"name":"Ada \\"ignore this\\"\\nLovelace"');
  expect(first).toContain('"knownBy":"@leon on Instagram"');
  expect(first).not.toContain('Last time');
  // Each retry says what to do about what went wrong. Only finding nobody widens the search.
  const retry = (fault: string) => researchPrompt(contact, {}, fault).split('\n').at(-1);
  expect(retry('The last reply confirmed no public profile.')).toContain('Search again more broadly');
  expect(retry('The last reply left out the city they are based in.')).toContain('return the same profiles with place filled in');
  expect(retry('The last reply was not the JSON object asked for.')).toContain('Reply with only the JSON object');
  expect(retry('The last request got no reply.')).toContain('never arrived');
  expect(researchPrompt({ name: 'n'.repeat(100), hint: 'c'.repeat(120), profiles: Array(8).fill({ platform: 'YouTube', account: 'a', url: 'u'.repeat(512) }) },
    { handle: 'h'.repeat(30), city: 'c'.repeat(64) }, 'f'.repeat(300)).length).toBeLessThan(6000);
});

test('a Stanley contact import requires a configured Stanley before writing any edges', async () => {
  const admin = createClient('http://127.0.0.1:1', 'test-service-key');
  const from = spyOn(admin, 'from');
  const connections = createConnections({ admin, lookup: async () => null });

  await expect(connections.link('member', [{ id: 'contact-1', name: 'Ada Lovelace' }], undefined, true))
    .rejects.toMatchObject({ code: 'setup_required', status: 503 });
  expect(from).not.toHaveBeenCalled();
});

test('a contact card’s social handles and loosely typed links become profile links', () => {
  // What iOS gives for a custom service, a built-in one, and a link typed by hand.
  const card = [{ service: 'Instagram', username: '@Ada.L', url: 'x-apple:Ada.L' }, { service: 'Twitter', username: 'ada', url: 'http://twitter.com/ada' },
    { service: 'Snapchat', username: 'ada', url: 'x-apple:ada' }, { url: 'www.tiktok.com/@ada' }, { service: 'Instagram', username: 'not a handle' }];
  const links = card.flatMap(entry => savedLink(entry) ?? []);
  expect(links).toEqual(['https://instagram.com/ada.l', 'https://x.com/ada', 'x-apple:ada', 'www.tiktok.com/@ada']);
  expect(socialProfiles(links).map(profile => profile.url)).toEqual(['https://instagram.com/ada.l', 'https://x.com/ada', 'https://tiktok.com/@ada']);
  expect(socialProfiles(['javascript:alert(1)', 'ftp://instagram.com/ada', 'https://instagram.com.evil.example/ada', 'instagram.com/reel/abc'])).toEqual([]);
});

test('linked contacts go to Stanley one at a time and each ends as found or not found', async () => {
  const reply = (value: unknown) => '```json\n' + JSON.stringify(value) + '\n```';
  const toronto = { name: 'Toronto, Canada', lat: 43.65, lng: -79.38 };
  // Stanley's answers for each contact, in the order he gives them. Null is no reply.
  const script: Record<string, (string | null)[]> = {
    'Ada Found': [reply({ found: true, profiles: ['https://www.instagram.com/Ada.Found/', 'https://x.com/adafound'], place: toronto })],
    'Bo Nobody': [reply({ found: false, profiles: [], place: null }), reply({ found: false, profiles: [], place: null }), reply({ found: true, profiles: ['https://x.com/never_asked'] })],
    'Cy Partial': [reply({ found: true, profiles: ['https://www.tiktok.com/@cypartial'], place: null }), 'Sorry, what?', null],
    'Di Card': [reply({ found: false, profiles: [], place: null }), reply({ found: false, profiles: [], place: null })],
    // Both cards carry a TikTok handle that TikTok says is gone.
    'Eli Mistyped': [reply({ found: true, profiles: ['https://www.instagram.com/eli/'], place: toronto })],
    'Flo Mistyped': [reply({ found: false, profiles: [], place: null }), reply({ found: false, profiles: [], place: null })],
  };
  const asked: string[] = [];
  const table = memoryEdges();
  const connections = createConnections({ admin: table.admin, lookup: async handle => handle === 'ada.found' ? 'https://cdn.test/ada.jpg' : null,
    // TikTok says the one handle is gone. No other platform answers here, so every other link is kept.
    fetch: (async (input: string | URL) => new Response('{}', { status: String(input).includes('gone') ? 400 : 503 })) as unknown as typeof fetch, breather: 0,
    ask: async (_connection, _id, prompt) => {
      const name = Object.keys(script).find(contact => prompt.includes(`"name":"${contact}"`))!;
      asked.push(name);
      return script[name].shift() ?? null;
    } });
  const via = { connection: { apiKey: 'k'.repeat(32) }, owner: { handle: 'leon', city: 'Toronto' } };
  // The iOS card for Di carries her Instagram as a service and a username.
  const contacts = [{ id: 'a', name: 'Ada Found' }, { id: 'b', name: 'Bo Nobody' }, { id: 'c', name: 'Cy Partial' },
    { id: 'd', name: 'Di Card', urls: [savedLink({ service: 'Instagram', username: 'di.card', url: 'x-apple:di.card' })!] }, { id: 'e', name: 'Ada F.' }, { id: 'f', name: 'Ada' },
    { id: 'g', name: 'Eli Mistyped', urls: ['https://www.tiktok.com/@eli_gone'] }, { id: 'h', name: 'Flo Mistyped', urls: ['https://www.tiktok.com/@flo_gone'] }];
  let state = await connections.link('member', contacts, via, true);
  expect(state).toMatchObject({ total: 8, done: 0, researching: 'a' });
  for (let turn = 0; state.done < state.total && turn < 200; turn++) {
    await Bun.sleep(5);
    state = await connections.read('member', via);
  }
  const found = Object.fromEntries(state.contacts.map(contact => [contact.id, contact]));
  expect(found.a).toMatchObject({ status: 'ready', handle: 'ada.found', avatar: 'https://cdn.test/ada.jpg', place: toronto });
  expect(found.a.profiles.map(profile => profile.url)).toEqual(['https://instagram.com/ada.found', 'https://x.com/adafound']);
  // Ada's card held only her name, so the match is marked for the member to check. Di's card had her handle.
  expect([found.a.byName, found.d.byName, found.b.byName]).toEqual([true, false, false]);
  // Two clean answers that he found nobody end it. The third is never asked for.
  expect(found.b).toMatchObject({ status: 'failed', profiles: [], handle: null });
  // The profile from the first answer survives two worse ones.
  expect(found.c).toMatchObject({ status: 'ready', handle: null, place: null });
  expect(found.c.profiles.map(profile => profile.url)).toEqual(['https://tiktok.com/@cypartial']);
  // A handle saved on the card stands even when Stanley finds nothing more.
  expect(found.d).toMatchObject({ status: 'ready', handle: 'di.card' });
  // A first name or a name cut to an initial is never sent to Stanley: he would answer with the first Ada he knows of.
  expect(found.e).toMatchObject({ status: 'failed', profiles: [], handle: null });
  expect(found.f).toMatchObject({ status: 'failed', profiles: [], handle: null });
  // Eli's dead handle is dropped, so the match rests on his name and says so. Flo is not found, and her dead handle goes too.
  expect(found.g).toMatchObject({ status: 'ready', handle: 'eli', byName: true });
  expect(found.g.profiles.map(profile => profile.url)).toEqual(['https://instagram.com/eli']);
  expect(found.h).toMatchObject({ status: 'failed', profiles: [] });
  expect(asked).toEqual(['Ada Found', 'Bo Nobody', 'Bo Nobody', 'Cy Partial', 'Cy Partial', 'Cy Partial', 'Di Card', 'Di Card', 'Eli Mistyped', 'Flo Mistyped', 'Flo Mistyped']);
  expect(['Keesha C.', 'Jemilla M', 'Dr. Ada L.', 'Segen', 'Mom ❤️', 'Zoë', '📷', 'Kate S (school run)', 'Анна С.', 'Sarkis - gym', 'Mike (work)',
    'Uncle Roger', 'Dr Patel', 'Auntie Linda', 'Mum Mobile'].every(tooShort)).toBe(true);
  expect(['Keesha Chung', 'Karen X Cheng', 'Henry’s Camera', '李子柒', 'ヒカキン', '李 明', 'Jen Bernard 📷 Ottawa', 'Peter Sarellas (video)',
    'Dave MacLeod - climbing', 'Mark Watson (comedian)', 'Tatiyanna Williams-Britton', 'Анна Сарвіра', 'Dr. Ada Lovelace', 'Nan Goldin'].some(tooShort)).toBe(false);
  expect(state.contacts.every(contact => contact.finishedAt)).toBe(true);
});

test('a contact with no public profile still sits at the city on their card', async () => {
  const table = memoryEdges();
  const mississauga = { name: 'Mississauga', country: 'Canada', latitude: 43.59, longitude: -79.64 };
  const connections = createConnections({ admin: table.admin, lookup: async () => null, breather: 0,
    fetch: (async (input: string | URL) => String(input).includes('geocoding-api') ? Response.json({ results: [mississauga] })
      : new Response('{}', { status: 503 })) as unknown as typeof fetch,
    ask: async () => '{"found":false, "profiles":[], "place":null, "evidence":"searched and found nobody"}' });
  const via = { connection: { apiKey: 'k'.repeat(32) }, owner: { handle: 'leon', city: 'Toronto' } };
  let state = await connections.link('member', [{ id: 'a', name: 'Arlo Private', city: 'Mississauga' }, { id: 'b', name: 'Bea Private' }], via, true);
  for (let turn = 0; state.done < state.total && turn < 200; turn++) {
    await Bun.sleep(5);
    state = await connections.read('member', via);
  }
  const found = Object.fromEntries(state.contacts.map(contact => [contact.id, contact]));
  expect(found.a).toMatchObject({ status: 'ready', profiles: [], handle: null, byName: false, place: { name: 'Mississauga, Canada', lat: 43.59, lng: -79.64 } });
  // With no city on the card there is nowhere to put them, and the member is told he found nobody.
  expect(found.b).toMatchObject({ status: 'failed', profiles: [], place: null });
});

test('profiles their platform says do not exist are dropped, and a card’s own links stay', async () => {
  const links = (urls: string[]) => socialProfiles(urls);
  // Older YouTube addresses count as profiles, and video pages do not.
  expect(links(['https://www.youtube.com/petermckinnon', 'https://youtube.com/c/Casey', 'https://youtube.com/user/ijustine', 'https://www.youtube.com/watch',
    'https://www.youtube.com/shorts/abc']).map(profile => profile.url)).toEqual(['https://youtube.com/petermckinnon', 'https://youtube.com/c/casey', 'https://youtube.com/user/ijustine']);
  const gone = ['youtube.com/@caseyneistat', 'tiktok.com/@nobody', 'actor=gone.bsky.social', 'twitter.com/deactivated'];
  const platform = (async (input: string | URL) => {
    const url = String(input);
    const missing = gone.some(part => decodeURIComponent(url).includes(part));
    // Instagram's own account is the one page asked for there: it shows whether Instagram is serving the server at all.
    if (url === 'https://www.instagram.com/instagram/') return new Response('<meta property="og:title" content="Instagram">');
    if (url.includes('instagram.com') || url.includes('linkedin.com')) throw new Error('never asked');
    const response = new Response('{}', { status: missing ? (/youtube|publish\.x/.test(url) ? 404 : 400) : 200 });
    Object.defineProperty(response, 'url', { value: url });
    return response;
  }) as typeof fetch;
  const profiles = links(['https://www.instagram.com/caseyneistat/', 'https://www.youtube.com/@caseyneistat', 'https://www.youtube.com/@casey', 'https://x.com/Casey',
    'https://x.com/deactivated', 'https://www.tiktok.com/@nobody', 'https://bsky.app/profile/gone.bsky.social', 'https://www.linkedin.com/in/casey']);
  const kept = await confirmResearch({ value: { profiles, place: null }, problems: [] }, [], platform);
  // LinkedIn can never be asked, so his link there goes. Instagram is not asking here, so that one stays.
  expect(kept.value?.profiles.map(profile => profile.url)).toEqual(['https://instagram.com/caseyneistat', 'https://youtube.com/@casey', 'https://x.com/casey']);
  // Threads can only say yes: a link stays when its page names the account, and goes when it shows the login page.
  const threads = links(['https://www.instagram.com/ada/', 'https://www.threads.net/@ada', 'https://www.threads.com/@ada_gone']);
  const threadsPage = (async (input: string | URL) => new Response(String(input).endsWith('/@ada')
    ? '<meta property="og:title" content="Ada (&#064;ada) &#x2022; Threads, Say more">' : '<meta property="og:title" content="Threads &#x2022; Log in">')) as unknown as typeof fetch;
  expect((await confirmResearch({ value: { profiles: threads, place: null }, problems: [] }, [], threadsPage)).value?.profiles.map(profile => profile.url))
    .toEqual(['https://instagram.com/ada', 'https://threads.com/@ada']);
  expect((await confirmResearch({ value: { profiles: threads, place: null }, problems: [] }, threads.slice(2), threadsPage)).value?.profiles).toHaveLength(3);
  // A link the platform says is gone is dropped even when the card saved it. With nothing left, the answer fails and says why.
  const tiktok = links(['https://www.tiktok.com/@nobody']);
  expect(await confirmResearch({ value: { profiles: tiktok, place: null }, problems: [] }, tiktok, platform)).toEqual({ problems: ['The profile links in the last reply do not exist.'] });
  expect(await confirmResearch({ value: { profiles: tiktok, place: null }, problems: [] }, [], platform)).toEqual({ problems: ['The profile links in the last reply do not exist.'] });
  expect(researchPrompt({ name: 'Ada', profiles: [], hint: null }, {}, 'The profile links in the last reply do not exist.').split('\n').at(-1)).toContain('Give only links you opened yourself');
  // An X account that exists stays whatever its handle: people often go by another name there.
  const mixed = links(['https://www.instagram.com/ada/', 'https://x.com/ada_lovelace', 'https://x.com/deactivated']);
  expect((await confirmResearch({ value: { profiles: mixed, place: null }, problems: [] }, [], platform)).value?.profiles.map(profile => profile.account)).toEqual(['ada', 'ada_lovelace']);
  // An Instagram account that does not open goes back to Stanley, but only while Instagram is opening accounts at all.
  const opens = (handles: string[]) => async (handle: string) => handles.includes(handle) ? 'https://cdn.test/photo.jpg' : null;
  const stale = links(['https://www.instagram.com/old.handle/', 'https://www.tiktok.com/@ada']);
  expect(await confirmResearch({ value: { profiles: stale, place: null }, problems: [] }, [], platform, opens([])))
    .toEqual({ value: { profiles: stale.slice(1), place: null }, problems: ['The Instagram account in the last reply does not exist now.'] });
  const blocked = (async (input: string | URL) => String(input).includes('instagram.com') ? new Response('', { status: 429 }) : platform(input)) as typeof fetch;
  expect((await confirmResearch({ value: { profiles: stale, place: null }, problems: [] }, [], blocked, opens([]))).value?.profiles).toEqual(stale);
  expect(await confirmResearch({ value: { profiles: stale, place: null }, problems: [] }, [], platform, opens(['old.handle']))).toEqual({ value: { profiles: stale, place: null }, problems: [] });
  // A dead Instagram handle on the card goes back to him the same way, and stays when Instagram cannot be asked.
  expect(await confirmResearch({ value: { profiles: stale, place: null }, problems: [] }, stale.slice(0, 1), platform, opens([])))
    .toEqual({ value: { profiles: stale.slice(1), place: null }, problems: ['The Instagram account in the last reply does not exist now.'] });
  expect((await confirmResearch({ value: { profiles: stale, place: null }, problems: [] }, stale.slice(0, 1), blocked, opens([]))).value?.profiles).toEqual(stale);
  expect(researchPrompt({ name: 'Ada', profiles: [], hint: null }, {}, 'The Instagram account in the last reply does not exist now.').split('\n').at(-1)).toContain('If it was renamed');
  // When the checks leave only a LinkedIn page, there is nothing left that anyone confirmed.
  const thin = links(['https://www.tiktok.com/@nobody', 'https://www.linkedin.com/in/ada']);
  expect((await confirmResearch({ value: { profiles: thin, place: null }, problems: [] }, thin.slice(1), platform)).value?.profiles).toEqual(thin.slice(1));
  expect(await confirmResearch({ value: { profiles: thin, place: null }, problems: [] }, [], platform)).toEqual({ problems: ['The profile links in the last reply do not exist.'] });
  // A platform that does not answer says nothing either way.
  const down = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  expect((await confirmResearch({ value: { profiles: tiktok, place: null }, problems: [] }, [], down)).value?.profiles).toEqual(tiktok);
});

test('a contact Stanley researched comes back from the Stanley cache without him, except Anthony Sistilli', async () => {
  const kept = new Map<string, string>();
  const cache = createStanleyCache('http://stanley-cache.internal', (async (input: URL, init?: RequestInit) => {
    const key = decodeURIComponent(input.pathname.slice('/kv/'.length));
    if (init?.method === 'PUT') { kept.set(key, init.body as string); return new Response(null, { status: 204 }); }
    return kept.has(key) ? new Response(kept.get(key)) : new Response(null, { status: 404 });
  }) as typeof fetch);
  const mississauga = { name: 'Mississauga', country: 'Canada', latitude: 43.59, longitude: -79.64 };
  const asked: string[] = [];
  const research = (table: ReturnType<typeof memoryEdges>) => createConnections({ admin: table.admin, lookup: async () => null, breather: 0, cache,
    fetch: (async (input: string | URL) => String(input).includes('geocoding-api') ? Response.json({ results: [mississauga] })
      : new Response('{}', { status: 503 })) as unknown as typeof fetch,
    ask: async (_connection, _id, prompt) => {
      asked.push(JSON.parse(prompt.split('\n')[2]).name);
      return '{"found":false, "profiles":[], "place":null, "evidence":"searched and found nobody"}';
    } });
  const via = { connection: { apiKey: 'k'.repeat(32) }, owner: { handle: 'leon', city: 'Toronto' } };
  const contacts = [{ id: 'a', name: 'Arlo Private', city: 'Mississauga' }, { id: 'b', name: 'Anthony Sistilli', city: 'Mississauga' }];
  async function run(connections: ReturnType<typeof createConnections>) {
    let state = await connections.link('member', contacts, via, true);
    for (let turn = 0; state.done < state.total && turn < 400; turn++) {
      await Bun.sleep(5);
      state = await connections.read('member', via);
    }
    return Object.fromEntries(state.contacts.map(contact => [contact.name, contact]));
  }

  const first = await run(research(memoryEdges()));
  expect(first['Arlo Private']).toMatchObject({ status: 'ready', place: { name: 'Mississauga, Canada' } });
  expect(asked.filter(name => name === 'Arlo Private').length).toBeGreaterThan(0);
  // The edge shows as found a moment before the answer is in the cache.
  for (let turn = 0; !kept.size && turn < 100; turn++) await Bun.sleep(5);
  expect([...kept.keys()]).toHaveLength(1);

  // A fresh database, as after the member's memory is gone: Arlo is found in the cache, and only Anthony is asked about.
  asked.length = 0;
  const again = await run(research(memoryEdges()));
  expect(again['Arlo Private']).toMatchObject({ status: 'ready', place: { name: 'Mississauga, Canada' } });
  expect(again['Anthony Sistilli']).toMatchObject({ status: 'ready' });
  expect(new Set(asked)).toEqual(new Set(['Anthony Sistilli']));
});
