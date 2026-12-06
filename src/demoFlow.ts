// Test mode starts only after holding Sign in with email for two seconds. No backend is needed.
// Leon and Parth both live here. Continue with Instagram signs in whoever is next, and the link
// stanconnect://demo/parth (or /leon) hands the phone to the other one.
// In a browser the same build runs the script too: /demo/parth is the link there, and state is kept in localStorage so it
// survives the page load.
// ponytail: on a phone state is in memory, so quitting the app starts the script over. Anything off-script answers from
// the preview fixtures. Move this behind the real API if the demo ever needs two phones.
import type { SocialProfile } from '../web/lib/contracts/contact-socials';
import type { ContactEdges, LinkContact, ResearchStep } from '../web/lib/contracts/contacts';
import type { CreatorMapStatus, CreatorMatch, CreatorPlaces, Place } from '../web/lib/contracts/creator-map';
import type { CreatorFeed, GroupLeaderboard } from '../web/lib/contracts/feed';
import type { Meet, MeetIdea, MeetPitch, MeetPlace, MeetPlan, MontageStyle } from '../web/lib/contracts/meet';
import type { CircleDirectory, Me, MemberDetail } from '../web/lib/contracts/member';
import type { OnboardingProgress } from '../web/lib/contracts/onboarding';
import type { Gateway } from './circle/runtime';
import { previewReads, previewRequest } from './preview';
import { limitAvatarLookups } from './ui/avatarHandles';

const scriptedDemo = process.env.EXPO_PUBLIC_DEMO === '1';
export let demoEnabled = false;
export type Persona = 'leon' | 'parth';
export type DemoNote = { title: string; body: string; path: string };

const uid = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// The montage each of them sends: an .mp4 the phone can stream. Without one the pitch shows its collab ideas only.
const people = {
  leon: { id: uid(1), name: 'Leon', handle: 'leonsilicon', bio: 'I build things with AI and film the whole process.',
    niches: ['Technology', 'Film'], montage: process.env.EXPO_PUBLIC_DEMO_MONTAGE_LEON || null },
  parth: { id: uid(2), name: 'Parth', handle: 'parthjairam', bio: 'Tech creator. I break down the tools and gadgets I actually use.',
    niches: ['Technology', 'Design'], montage: process.env.EXPO_PUBLIC_DEMO_MONTAGE_PARTH || null },
};
const other = (persona: Persona): Persona => persona === 'leon' ? 'parth' : 'leon';
const personaOf = (userId: string) => (Object.keys(people) as Persona[]).find(key => people[key].id === userId);

const creator = (handle: string, name: string, reason: string, city: string, lat: number, lng: number): CreatorMatch =>
  ({ handle, name, avatar: null, reason, topics: ['Technology'], place: { name: city, lat, lng } });
const creators = [
  creator('mkbhd', 'Marques Brownlee', 'Crisp, honest tech reviews. The bar for how a gadget video should look.', 'New York', 40.71, -74.01),
  creator('mrwhosetheboss', 'Arun Maini', 'Explains phones and big tech with visuals anyone can follow.', 'Nottingham', 52.95, -1.15),
  creator('petermckinnon', 'Peter McKinnon', 'Cinematic b-roll and editing tricks you can use the same day.', 'Toronto', 43.65, -79.38),
  creator('ijustine', 'Justine Ezarik', 'Playful first looks at every new device.', 'Los Angeles', 34.05, -118.24),
  creator('caseyneistat', 'Casey Neistat', 'Daily-life storytelling that makes a vlog feel like a film.', 'New York', 40.73, -73.99),
  creator('ali.abdaal', 'Ali Abdaal', 'Calm, structured videos on working and creating better.', 'London', 51.51, -0.13),
  creator('nicktarmo', 'Nick Tarmossin', 'Navigates social media, tech and entrepreneurship while building Stan.', 'Toronto', 43.65, -79.38),
];

// Test mode's creators arrive with only their country, as a creator Stanley names without a city does. He finds each
// city a few seconds apart once the globe asks, so the rough markers can be seen gliding home.
const country = {
  us: { name: 'United States', lat: 39.8, lng: -98.6 },
  uk: { name: 'United Kingdom', lat: 54, lng: -2.5 },
  ca: { name: 'Canada', lat: 56.1, lng: -106.3 },
} satisfies Record<string, Place>;
const creatorAreas: Record<string, Place> = { mkbhd: country.us, mrwhosetheboss: country.uk, petermckinnon: country.ca,
  ijustine: country.us, caseyneistat: country.us, 'ali.abdaal': country.uk, nicktarmo: country.ca };
const locatingSince = new Map<string, number>();

type Found = LinkContact & { handle: string | null; place: Place; profiles: SocialProfile[]; note: string };
const social = (platform: SocialProfile['platform'], account: string): SocialProfile => ({ platform, account,
  url: platform === 'Instagram' ? `https://instagram.com/${account}` : platform === 'TikTok' ? `https://tiktok.com/@${account}`
    : platform === 'YouTube' ? `https://youtube.com/@${account}` : `https://linkedin.com/in/${account}` });
const found = (n: number, name: string, city: string, lat: number, lng: number, note: string, profiles: SocialProfile[]): Found => ({
  id: `demo-contact-${n}`, name, city, place: { name: city, lat, lng }, note, profiles,
  handle: profiles.find(profile => profile.platform === 'Instagram')?.account ?? null,
});
/** Leon's address book, and what Stanley finds for each. */
const book = [
  found(1, 'Amara Okafor', 'London', 51.51, -0.13, 'Brand designer with 18K followers', [social('Instagram', 'amara.designs'), social('TikTok', 'amara.designs')]),
  found(2, 'Devon Brooks', 'New York', 40.71, -74.01, 'Builds furniture on camera, 52K followers', [social('Instagram', 'devonbuilds'), social('YouTube', 'devonbuilds')]),
  found(3, 'Kenji Watanabe', 'Tokyo', 35.68, 139.69, 'Coding tutorials, 31K subscribers', [social('YouTube', 'kenjicodes'), social('Instagram', 'kenji.codes')]),
  found(4, 'Maya Chen', 'Toronto', 43.65, -79.38, 'Food creator with 64K followers', [social('Instagram', 'mayacooks'), social('TikTok', 'mayacooks')]),
  found(5, 'Noah Fischer', 'Berlin', 52.52, 13.4, 'Product manager, not a creator', [social('LinkedIn', 'noah-fischer')]),
  found(6, 'Sofia Alvarez', 'Mexico City', 19.43, -99.13, 'Short films, 22K followers', [social('Instagram', 'sofia.films'), social('TikTok', 'sofia.films')]),
];
/** How long Stanley takes on each contact. */
const LOOKUP = 2500;

const spot = (name: string, address: string, why: string): MeetPlace => ({ name, address, why,
  mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${address}`)}`,
  imageUrl: `https://picsum.photos/seed/${encodeURIComponent(name)}/800/600` });
// Stan HQ comes last, so both of them pass on two spots before the one they heart.
const deck = [
  spot('Lazy Barista', '157 Queens Quay E, Toronto, ON', 'A tiny waterfront counter steps from Sugar Beach, made for a coffee and a stroll by the lake.'),
  spot('Balzac’s Distillery District', '1 Trinity St, Toronto, ON', 'Chandeliers and brick in the Distillery’s old pump house, the kind of room that makes every shot look good.'),
  spot('Stan HQ', '100 Queens Quay E, Toronto, ON', 'Stan’s office on the waterfront, where Stan Connect was built. Big tables and good light for filming.'),
];
// Tomorrow at 2 p.m. Toronto winter time, then two later hours both calendars have free.
const times = [[1, 19], [2, 16], [3, 21]].map(([days, hour]) => {
  const at = new Date();
  at.setUTCDate(at.getUTCDate() + days);
  at.setUTCHours(hour, 0, 0, 0);
  return at.toISOString();
});
const ideas: Record<Persona, MeetIdea[]> = {
  leon: [{ title: 'Build it, then review it', detail: 'Leon builds an AI tool on camera and you give it your honest review.' },
    { title: 'Desk setup swap', detail: 'Film each other’s setups and trade one thing you’d steal.' }],
  parth: [{ title: 'Guest spot', detail: 'Parth breaks down the gear behind one of your builds.' },
    { title: 'Same gadget, two takes', detail: 'You each film the same launch and cut the videos together.' }],
};

type Votes = { hearts: string[]; passes: string[]; ranking: number[] | null };
// Parth has already onboarded: he signs in to these Inspo Groups, every one ready, with @nicktarmo's as his home group.
const parthGroups = ['nicktarmo', 'mkbhd', 'ijustine'];
const fresh = () => ({
  active: null as Persona | null,
  next: 'leon' as Persona,
  seen: [] as Persona[],
  onboarding: { leon: { step: 'contacts', inspirations: [] }, parth: { step: 'complete', inspirations: [...parthGroups] } } as Record<Persona, OnboardingProgress>,
  follows: { leon: [] as string[], parth: [...parthGroups] },
  linked: [] as LinkContact[],
  linkedAt: 0,
  wants: { leon: false, parth: false },
  /** Parth said not now to meeting Leon. */
  passed: false,
  calendar: { leon: false, parth: false },
  style: { leon: 'clean', parth: 'anime' } as Record<Persona, MontageStyle>,
  votes: { leon: { hearts: [], passes: [], ranking: null }, parth: { hearts: [], passes: [], ranking: null } } as Record<Persona, Votes>,
  // The latest thing each of them has to be told. It shows as a banner the next time the phone is theirs.
  notes: { leon: null, parth: null } as Record<Persona, DemoNote | null>,
});
const storageKey = 'stan-connect:demo';
const storage = scriptedDemo && typeof window !== 'undefined' ? window.localStorage : undefined;
let state: ReturnType<typeof fresh> = fresh();
const save = () => storage?.setItem(storageKey, JSON.stringify(state));
const listeners = new Set<() => void>();
const emit = () => { save(); listeners.forEach(listener => listener()); };

export function subscribeDemo(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const demoPersona = () => state.active;
export const demoUserId = () => state.active && people[state.active].id;
export const demoNote = () => state.active && state.notes[state.active];
export const demoHome = () => state.active && state.onboarding[state.active].step !== 'complete' ? '/onboarding' : '/web';

function notify(persona: Persona, title: string, body: string, path = '/meet') {
  state.notes[persona] = { title, body, path };
}

export function clearDemoNote() {
  if (!state.active || !state.notes[state.active]) return;
  state.notes[state.active] = null;
  emit();
}

/** Continue with Instagram: signs in whoever the script is waiting for. */
export function demoSignIn() {
  state.active = state.next;
  if (!state.seen.includes(state.next)) state.seen.push(state.next);
  state.next = other(state.next);
  emit();
}

/** Called only by the landing page's two-second hold, in every build. */
export function enterDemo() {
  if (demoEnabled) return;
  const saved = storage?.getItem(storageKey);
  state = saved ? JSON.parse(saved) : fresh();
  demoEnabled = true;
  limitAvatarLookups([...creators.map(entry => entry.handle), people.leon.handle, people.parth.handle]);
  if (!storage) void forgetReveals().catch(() => {});
  if (storage) demoLink(window.location.pathname);
  if (!state.active) demoSignIn();
  else emit();
}

export function demoSignOut() {
  demoEnabled = false;
  limitAvatarLookups(null);
  if (state.active) state.next = other(state.active);
  state.active = null;
  emit();
}

/** Hands the phone to `persona`. Their first time, they land on Welcome and sign in themselves. */
export function demoSwitch(persona: Persona) {
  if (state.seen.includes(persona)) state.active = persona;
  else [state.active, state.next] = [null, persona];
  emit();
}

/** The persona a stanconnect://demo/… link (or, in a browser, a /demo/… page) names; `reset` starts the script over. */
export function demoLink(url: string) {
  const target = /^(?:stanconnect:\/)?\/demo\/(leon|parth|reset)\/?$/.exec(url)?.[1];
  if (target === 'reset') {
    state = fresh();
    void forgetReveals().catch(() => {});
    emit();
  } else if (target) demoSwitch(target as Persona);
  return Boolean(target);
}

// Meet shows each place reveal once per phone. A fresh run of the script has to show it again.
async function forgetReveals() {
  // Loaded here so the script can be tested without a phone.
  const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
  const prefixes = Object.values(people).map(({ id }) => `meet-reveal:${id}:`);
  const keys = (await AsyncStorage.getAllKeys()).filter(key => prefixes.some(prefix => key.startsWith(prefix)));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}

export const demoOnboarding = (userId: string) => state.onboarding[personaOf(userId) ?? 'leon'];

export function saveDemoOnboarding(userId: string, progress: OnboardingProgress) {
  const persona = personaOf(userId);
  if (!persona) return;
  const joined = progress.step === 'complete' && state.onboarding[persona].step !== 'complete';
  state.onboarding[persona] = progress;
  save();
  if (joined && persona === 'leon') {
    notify('parth', `Leon just joined @${sharedGroup()}’s Inspo Group`, 'You’re in it too. Connectly cut a montage of Leon so you can see if you’d click.',
      `/meet/newcomer/${people.leon.id}`);
  }
}

/** The contacts onboarding offers Leon, in place of the phone's address book. */
export const demoContacts = (): LinkContact[] => book.map(({ id, name, city }) => ({ id, name, city }));

/** The Inspo Group Leon and Parth share. If Leon picked none of Parth's, his first pick stands in. */
const sharedGroup = () => state.follows.leon.find(handle => state.follows.parth.includes(handle)) ?? state.follows.leon[0] ?? state.follows.parth[0];

function me(persona: Persona): Me {
  const base = previewReads['/me'] as Me;
  const { id, name, handle, bio, niches } = people[persona];
  return {
    ...base, userId: id, instagramHandle: handle,
    profile: { ...base.profile!, userId: id, displayName: name, bio, nicheTags: niches, formatTags: ['Short video'] },
    membership: { ...base.membership!, userId: id, inspirationHandle: state.follows[persona][0] ?? null },
    onboarding: state.onboarding[persona],
  };
}

function directory(): CircleDirectory {
  const base = previewReads['/circle'] as CircleDirectory;
  const members = (Object.keys(people) as Persona[]).map(key => {
    const { id, name, bio, niches } = people[key];
    return { ...base.members[0], userId: id, displayName: name, bio, nicheTags: niches, formatTags: ['Short video'] };
  });
  return { ...base, members, groupMemberIds: members.map(member => member.userId) };
}

// When each group was joined this session. A new group sets itself up for a few seconds, as a real one does while the
// API pulls its videos, so its setup state shows and then hands over without a refresh.
const joinedAt = new Map<string, number>();
const SETTING_UP = 12_000;
const settingUp = (persona: Persona, handle: string) => Date.now() - (joinedAt.get(`${persona}:${handle}`) ?? 0) < SETTING_UP;

function feed(persona: Persona): CreatorFeed {
  const followed = state.follows[persona];
  return {
    homeGroup: followed[0] ?? null,
    followed: followed.map(handle => ({ handle, avatar: null, mediaStatus: settingUp(persona, handle) ? 'pending' : 'ready',
      latestReel: null, posts: [],
      knownFor: creators.find(item => item.handle === handle)?.reason ?? null })),
    discover: creators.map(item => item.handle).filter(handle => !followed.includes(handle)),
  };
}

/** Leon's contacts, with Stanley finishing one every few seconds from the moment they were linked. */
function edges(persona: Persona): ContactEdges {
  if (persona !== 'leon') return { total: 0, done: 0, researching: null, contacts: [] };
  const contacts = state.linked.flatMap((linked, index) => {
    const entry = book.find(item => item.id === linked.id);
    if (!entry) return [];
    const startedAt = state.linkedAt + index * LOOKUP;
    const done = Date.now() >= startedAt + LOOKUP;
    const at = (offset: number) => new Date(startedAt + offset).toISOString();
    const steps: ResearchStep[] = [
      { kind: 'search', text: `Searching for ${entry.name} in ${entry.place.name}`, at: at(0) },
      ...(done ? [{ kind: 'found' as const, text: `${entry.note}. Based in ${entry.place.name}.`, at: at(LOOKUP) }] : []),
    ];
    return [{ id: entry.id, name: entry.name, avatar: null, pushed: false, attempts: 0, steps,
      handle: done ? entry.handle : null, profiles: done ? entry.profiles : [], place: done ? entry.place : null,
      status: done ? 'ready' as const : 'researching' as const, finishedAt: done ? at(LOOKUP) : null }];
  });
  return { total: contacts.length, done: contacts.filter(contact => contact.finishedAt).length, contacts,
    researching: contacts.find(contact => !contact.finishedAt)?.id ?? null };
}

const swiped = (votes: Votes, name: string) => votes.hearts.includes(name) || votes.passes.includes(name);
const lockedPlace = () => deck.find(item => state.votes.leon.hearts.includes(item.name) && state.votes.parth.hearts.includes(item.name)) ?? null;

function meet(persona: Persona): Meet {
  const partner = other(persona);
  const them = people[partner];
  const [mine, theirs] = [state.votes[persona], state.votes[partner]];
  const mutual = state.wants.leon && state.wants.parth;
  const pitch = (who: Persona): MeetPitch => ({ video: people[who].montage ? 'ready' : 'unavailable', videoUrl: people[who].montage, ideas: ideas[who] });
  const about = { userId: them.id, name: them.name, handle: them.handle };
  const suggested = persona === 'parth' && state.onboarding.leon.step === 'complete' && !state.wants.parth && !state.wants.leon && !state.passed
    ? [{ ...about, group: sharedGroup(), pitch: pitch('leon') }] : [];
  const received = state.wants[partner] && !state.wants[persona] ? [{ ...about, createdAt: new Date().toISOString(), pitch: pitch(partner) }] : [];
  const place = lockedPlace();
  const settled = Boolean(place && mine.ranking && theirs.ranking);
  const plan: MeetPlan | null = mutual && state.calendar.leon && state.calendar.parth ? {
    status: settled ? 'planned' : 'choosing', place, times, ranking: mine.ranking,
    startAt: settled ? times[mine.ranking!.find(index => theirs.ranking!.includes(index)) ?? 0] : null,
    deck: place ? [] : deck.filter(item => !swiped(mine, item.name)),
    partner: { swiped: deck.every(item => swiped(theirs, item.name)), ranked: Boolean(theirs.ranking) },
  } : null;
  const todo = mutual && (!state.calendar[persona] || (plan?.status === 'choosing' && (plan.deck.length > 0 || !plan.ranking)));
  const shared = sharedGroup();
  return {
    calendar: state.calendar[persona], calendarAvailable: true, origin: 'Downtown Toronto', montageStyle: state.style[persona], montageHost: null,
    badge: suggested.length + received.length + Number(todo),
    sent: state.wants[persona] && !mutual ? [them.id] : [],
    ties: [{ userId: them.id, contact: false, inspires: false, mutualContacts: 0, inspo: shared ? [shared] : [] }],
    suggested, received,
    matches: mutual ? [{ ...about, partnerReady: state.calendar[partner], plan }] : [],
  };
}

type MeetBody = { want?: boolean; montageStyle?: MontageStyle; name?: string; vote?: 'heart' | 'like' | 'pass'; ranking?: number[] };

function meetWrite(persona: Persona, path: string, body: MeetBody = {}): unknown {
  const partner = other(persona);
  const me = people[persona].name;
  const mine = state.votes[persona];
  if (path === '/meet/calendar') {
    state.calendar[persona] = true;
    if (state.calendar[partner]) notify(partner, `Plan your meetup with ${me}`, 'Swipe the spots and confirm a time.');
    // No URL: there's no Google to open, and the calendar is already connected.
    return { url: null };
  }
  if (path === '/meet/settings') {
    if (body.montageStyle) state.style[persona] = body.montageStyle;
  } else if (typeof body.want === 'boolean') {
    if (body.want && !state.wants[persona]) {
      if (state.wants[partner]) notify(partner, `${me} wants to meet you too`, 'Connect your calendar and Connectly will find a time and a place.');
      else notify(partner, `${me} wants to meet you`, `Connectly cut their Montage Pitch for you${state.style[persona] === 'clean' ? '' : `, ${state.style[persona]} style`}.`);
    }
    if (!body.want && persona === 'parth' && !state.wants.leon) state.passed = true;
    state.wants[persona] = body.want;
  } else if (body.ranking) {
    mine.ranking = body.ranking;
    const place = lockedPlace();
    if (place && state.votes[partner].ranking) notify(partner, `You’re meeting ${me}`, `${me} confirmed the time. See you at ${place.name}.`);
  } else if (body.name && body.vote && !lockedPlace()) {
    mine.hearts = mine.hearts.filter(name => name !== body.name);
    mine.passes = mine.passes.filter(name => name !== body.name);
    // A thumbs-up counts as swiped, and only a shared heart picks the spot.
    (body.vote === 'heart' ? mine.hearts : mine.passes).push(body.name);
    const place = lockedPlace();
    if (place) notify(partner, `It’s set. You’re meeting ${me} at ${place.name}`, 'You both picked it. Now confirm the time.');
    // Both went through every spot without a shared heart: deal the deck again.
    else if (deck.every(item => swiped(mine, item.name) && swiped(state.votes[partner], item.name))) {
      for (const votes of Object.values(state.votes)) Object.assign(votes, { hearts: [], passes: [] });
    }
  }
  return meet(persona);
}

const pause = (ms: number) => new Promise(done => setTimeout(done, ms));

export const demoRequest: Gateway = async (target, method, body) => {
  const persona = state.active;
  if (!persona) return { error: { code: 'unauthenticated', message: 'Sign in to continue.', status: 401 } };
  const path = target.split('?')[0];
  const verb = method.toUpperCase();
  const input = (body ?? {}) as Record<string, unknown>;
  let data: unknown;
  if (path === '/me') data = me(persona);
  else if (path === '/circle') data = directory();
  else if (path.startsWith('/circle/members/')) {
    const member = directory().members.find(entry => entry.userId === path.slice('/circle/members/'.length));
    data = member && { ...member, summary: null, evidence: [], connection: null } satisfies MemberDetail;
  } else if (path === '/feed' && verb === 'GET') data = feed(persona);
  // The preview fixtures' board is full of people who aren't in this script.
  else if (path === '/feed/leaderboard' && verb === 'GET') data = { me: people[persona].id, resetsAt: times[2], entries: [], posts: [] } satisfies GroupLeaderboard;
  else if (path === '/feed/follow') {
    const handle = String(input.handle);
    state.follows[persona] = state.follows[persona].filter(item => item !== handle).concat(input.following ? [handle] : []);
    if (input.following) joinedAt.set(`${persona}:${handle}`, Date.now());
    data = feed(persona);
  } else if (path === '/me/contacts') {
    if (verb === 'POST' && persona === 'leon') {
      state.linked = input.contacts as LinkContact[];
      state.linkedAt = Date.now();
    } else if (verb === 'DELETE') state.linked = state.linked.filter(contact => input.id && contact.id !== input.id);
    data = edges(persona);
  } else if (path === '/me/creator-map') {
    data = { status: 'ready', result: { lane: people[persona].bio, avatar: null,
      matches: creators.filter(item => state.follows[persona].includes(item.handle))
        .map(item => ({ ...item, place: null, area: creatorAreas[item.handle] ?? null })) } } satisfies CreatorMapStatus;
  } else if (path === '/me/creator-places') {
    const now = Date.now();
    const places: CreatorPlaces['places'] = {};
    const pending: string[] = [];
    for (const handle of input.handles as string[]) {
      if (!locatingSince.has(handle)) locatingSince.set(handle, now);
      const creator = creators.find(item => item.handle === handle);
      const turn = Math.max(0, state.follows[persona].indexOf(handle));
      if (!creator || now - locatingSince.get(handle)! >= 4000 + turn * 3000) {
        places[handle] = { place: creator?.place ?? null, area: creatorAreas[handle] ?? null };
      } else pending.push(handle);
    }
    data = { places, pending } satisfies CreatorPlaces;
  } else if (path === '/me/inspo-suggestions') {
    // Long enough to see Stanley thinking.
    await pause(900);
    const exclude = (input.exclude as string[] | undefined) ?? [];
    data = { status: 'ready', suggestions: creators.filter(item => !exclude.includes(item.handle)) };
  } else if (path === '/meet' && verb === 'GET') data = meet(persona);
  else if (path.startsWith('/meet/') && !path.startsWith('/meet/montage')) data = meetWrite(persona, path, input as MeetBody);
  if (verb !== 'GET') save();
  return data === undefined ? previewRequest(target, method, body) : { data };
};
