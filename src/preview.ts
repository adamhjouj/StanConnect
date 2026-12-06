// Preview mode: EXPO_PUBLIC_PREVIEW=1 opens the app as an admitted member on made-up data, with no sign-in and no backend.
// ponytail: fixtures are static, so writes answer but nothing changes. Keep state here if a screen needs to see its own edits.
import type { ContactEdges } from '../web/lib/contracts/contacts';
import type { CreatorMapStatus, CreatorMatch } from '../web/lib/contracts/creator-map';
import type { CreatorFeed, CreatorGroup, GroupLeaderboard, Inbox, NetworkActivityFeed } from '../web/lib/contracts/feed';
import type { Meet, MeetPlace } from '../web/lib/contracts/meet';
import type { CircleDirectory, Connections, Me, MemberDetail } from '../web/lib/contracts/member';
import type { MessagePage } from '../web/lib/contracts/round';
import type { Gateway } from './circle/runtime';

export const previewEnabled = process.env.EXPO_PUBLIC_PREVIEW === '1';

const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const days = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
// Made-up people need faces and made-up studios need pictures, or every screen previews as a wall of initials.
const face = (n: number, woman = true) => `https://randomuser.me/api/portraits/${woman ? 'women' : 'men'}/${n}.jpg`;
const picture = (seed: string) => `https://picsum.photos/seed/${seed}/400/400`;
const [self, circleId] = [id(1), id(100)];
const provenance = { kind: 'founding' as const, label: 'Founding member', inviter: null };

const card = (n: number, displayName: string, bio: string, nicheTags: string[], formatTags: string[]) => ({
  userId: id(n), displayName, bio, city: 'Toronto', timezone: 'America/Toronto', links: [], nicheTags, formatTags,
  stage: 'building' as const, strengthTags: ['Editing'], needTags: ['Storytelling'], cardShare: true, version: 1,
  provenance, completedMeeting: n % 2 === 0,
});
const members = [
  card(1, 'Alex Morgan', 'I make short films about the people behind small shops.', ['Film', 'Photography'], ['Short film']),
  card(2, 'Maya Shah', 'I shoot people, places, and the little things in between. Usually carrying a film camera.', ['Photography', 'Design'], ['Photo essay']),
  card(3, 'Jules Okafor', 'Playful illustrations, gig posters, and little printed things.', ['Illustration', 'Fashion'], ['Zine']),
  card(4, 'Alex Lin', 'Independent music and moving images are my favourite pairing.', ['Music', 'Film'], ['Music video']),
  card(5, 'Sam Rivera', 'I write about food and the people who make it.', ['Writing', 'Food'], ['Newsletter']),
];
const circle = { id: circleId, name: 'Toronto Circle', city: 'Toronto' as const, timezone: 'America/Toronto', cadenceDays: 14 as const,
  active: true, isDemo: true, version: 1 };
const { provenance: _provenance, completedMeeting: _met, ...profile } = members[0];

const me: Me = {
  userId: self, instagramHandle: 'alexmorgan.films', hasVerifiedEmail: true, profile,
  settings: { aiConsent: true, pairEvidenceConsent: true, followerCount: 12400, followerReportedAt: days(-7), travelNote: null,
    profileComplete: true, version: 1 },
  membership: { circleId, userId: self, path: 'founding', status: 'admitted', inviteId: null, inspirationHandle: 'northlight.films',
    inviteAllowance: 3, admittedAt: days(-30), reviewedBy: null, publicReason: null, version: 1 },
  circle, curator: false, onboarding: { step: 'complete', inspirations: ['northlight.films', 'paperboat.studio'] },
  destination: '/circle', evidence: [], summary: null,
};

const matches: CreatorMatch[] = [
  { handle: 'northlight.films', name: 'Northlight Films', avatar: picture('northlight'), reason: 'Documents small makers the way you do.', topics: ['Film', 'Craft'], place: { name: 'Toronto', lat: 43.65, lng: -79.38 } },
  { handle: 'paperboat.studio', name: 'Paperboat Studio', avatar: picture('paperboat'), reason: 'Short, warm portraits of shop owners.', topics: ['Photography'], place: { name: 'Montréal', lat: 45.5, lng: -73.57 } },
  { handle: 'slowfeast', name: 'Slow Feast', avatar: picture('slowfeast'), reason: 'Food stories told through the people cooking.', topics: ['Food', 'Writing'], place: { name: 'Lisbon', lat: 38.72, lng: -9.14 } },
  { handle: 'tokyo.afterhours', name: 'Tokyo After Hours', avatar: picture('tokyonight'), reason: 'Night street films with a similar pace.', topics: ['Film', 'Music'], place: { name: 'Tokyo', lat: 35.68, lng: 139.69 } },
];
const ownFace = face(32, false);
const creatorMap: CreatorMapStatus = { status: 'ready', result: { lane: 'Short films about makers', matches, avatar: ownFace } };

const contact = (n: number, name: string, handle: string, city: string, lat: number, lng: number, avatar: string): ContactEdges['contacts'][number] => ({
  id: `contact-${n}`, name, handle, place: { name: city, lat, lng }, avatar, status: 'ready', finishedAt: days(-1), pushed: false,
  attempts: 1, steps: [], profiles: [{ platform: 'Instagram', account: handle, url: `https://instagram.com/${handle}` }],
});
const contacts: ContactEdges = { total: 3, done: 3, researching: null, contacts: [
  contact(1, 'Priya Nair', 'priya.makes', 'Vancouver', 49.28, -123.12, face(65)),
  contact(2, 'Tom Becker', 'tombecker', 'Berlin', 52.52, 13.4, face(41, false)),
  contact(3, 'Lena Ortiz', 'lena.ortiz', 'Mexico City', 19.43, -99.13, face(17)),
] };

const post = (handle: string, hours: number, caption: string, take: string) => ({
  id: `${handle}-${hours}`, url: `https://www.instagram.com/p/${handle.replace(/\W/g, '')}${hours}/`, publishedAt: days(-hours / 24),
  video: true, videoUrl: null, caption, preview: { status: 'ready' as const, text: take, source: 'video' as const },
});
const group = (handle: string, knownFor: string, posts: CreatorGroup['posts']): CreatorGroup => ({
  handle, avatar: matches.find(match => match.handle === handle)?.avatar ?? null, knownFor, mediaStatus: 'ready', latestReel: null, posts,
});
const feed: CreatorFeed = {
  homeGroup: 'northlight.films',
  followed: [
    group('northlight.films', 'Short documentaries about makers', [
      post('northlight.films', 3, 'A morning with the last neon sign maker downtown.\n#neon #toronto',
        'One continuous handheld take that follows the glass from flame to sign, with no music, just the torch. The cut lands on the sign switching on at dusk.'),
      post('northlight.films', 52, 'What the studio looks like at 5 a.m.',
        'Quiet B-roll of an empty workshop, then the owner arriving. Shot on a 35mm lens at eye level, so it feels like you walked in with them.'),
    ]),
    group('paperboat.studio', 'Portraits of shop owners', [
      post('paperboat.studio', 9, 'Mr. Lee has fixed watches on Spadina for 41 years.',
        'A still portrait that slowly becomes video. The owner talks over close-ups of his hands, and the last frame is the shop sign.'),
      post('paperboat.studio', 75, 'Three bakers, one oven, 4 a.m.',
        'Fast cuts timed to the kneading, then one long shot when the bread comes out. Captions carry the story instead of a voiceover.'),
    ]),
  ],
  discover: ['slowfeast', 'tokyo.afterhours'],
};
// Posts and meetups add up to the XP. Your posts here count, so two of them carry you past Jules and up the board.
let previewPosts = 0;
const week: [member: number, posts: number, meetups: number][] = [[1, 4, 2], [2, 1, 1], [0, 5, 0], [4, 3, 0], [3, 2, 0]];
// The week ends at the next Monday's midnight, the same moment on every launch, as the server's does.
const weekEnds = new Date(new Date().setHours(24 * ((8 - new Date().getDay()) % 7 || 7), 0, 0, 0)).toISOString();
const leaderboard = (handle: string): GroupLeaderboard => ({
  me: self, resetsAt: weekEnds,
  entries: week.map(([member, posts, meetups]) => {
    const own = posts + (member === 0 ? previewPosts : 0);
    return { userId: members[member]!.userId, name: members[member]!.displayName, xp: own * 10 + meetups * 50, posts: own, meetups };
  }).sort((a, b) => b.xp - a.xp),
  // Each group has its own posts, so their ids differ between groups.
  posts: [
    { id: `${handle}:post-1`, userId: id(2), name: 'Maya Shah', text: 'Photo walk on Saturday morning, who’s in?', xp: 10, createdAt: days(-1) },
    { id: `${handle}:post-2`, userId: self, name: 'Alex Morgan', text: 'Rough cut of the neon film is done.', xp: 10, createdAt: days(-2) },
  ],
});
const [introId, chatId] = [id(300), id(301)];
const inbox: Inbox = { matches: [
  { id: introId, status: 'offered', version: 1, currentVersion: 1, createdAt: days(-0.2), partnerName: 'Jules Okafor' },
  { id: chatId, status: 'planning', version: 2, currentVersion: 2, createdAt: days(-3), partnerName: 'Maya Shah' },
] };
const message = (n: number, authorId: string, text: string, hoursAgo: number) =>
  ({ id: `message-${n}`, authorId, text, clientMessageId: `client-${n}`, createdAt: days(-hoursAgo / 24) });
const thread: MessagePage = { canMessage: true, nextCursor: null, messages: [
  message(1, id(2), 'Hey! Stanley said we both shoot people at work. Coffee this week?', 30),
  message(2, self, 'Yes! I’m free Thursday after 4.', 29),
  message(3, id(2), 'Thursday works. Sam James on Harbord? I’ll bring the film camera.', 2),
] };
const network: NetworkActivityFeed = { status: 'ready', videos: [
  { id: 'priya-1', handle: 'priya.makes', avatar: face(65), url: 'https://www.instagram.com/p/priyamakes1/', publishedAt: days(-0.08),
    caption: 'Glazing day. Forty mugs, two cracked, zero regrets.' },
  { id: 'lena-1', handle: 'lena.ortiz', avatar: face(17), url: 'https://www.instagram.com/p/lenaortiz1/', publishedAt: days(-0.6),
    caption: 'Market tour in Coyoacán, part two.' },
] };

const spot = (name: string, address: string, why: string): MeetPlace => ({
  name, address, why, mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}`,
  imageUrl: `https://picsum.photos/seed/${encodeURIComponent(name)}/800/600`,
});
const meet: Meet = {
  calendar: false, calendarAvailable: false, origin: 'West Queen West, Toronto', montageStyle: 'clean', montageHost: null, badge: 1,
  sent: [id(5)],
  ties: [
    { userId: id(2), contact: true, inspires: false, mutualContacts: 2, inspo: ['northlight.films'] },
    { userId: id(3), contact: false, inspires: true, mutualContacts: 1, inspo: [] },
  ],
  received: [{ userId: id(3), name: 'Jules Okafor', handle: 'jules.draws', createdAt: days(-1), pitch: { video: 'unavailable', videoUrl: null,
    ideas: [{ title: 'A poster for your next film', detail: 'Jules illustrates, you shoot the making-of.' },
      { title: 'Zine swap', detail: 'Trade one printed thing each and talk through how it was made.' }] } }],
  matches: [{ userId: id(2), name: 'Maya Shah', handle: 'maya.shoots', partnerReady: true, plan: {
    status: 'choosing', startAt: null, place: null, ranking: null, partner: { swiped: false, ranked: false },
    times: [days(2), days(3), days(5)],
    deck: [spot('Sam James Coffee Bar', '297 Harbord St', 'Quiet tables and good light.'), spot('Trinity Bellwoods Park', '790 Queen St W', 'Easy place for a photo walk.')],
  } },
  // A plan you've both settled, so the Meet tab plays its reveal once and then shows the meetup.
  { userId: id(4), name: 'Alex Lin', handle: 'alexlin.sound', partnerReady: true, plan: {
    status: 'planned', startAt: new Date(new Date(days(3)).setHours(10, 30, 0, 0)).toISOString(), ranking: [0], partner: { swiped: true, ranked: true },
    place: spot('Pilot Coffee Roasters', '50 Wagstaff Dr', 'Big tables, room to lay out gear.'), deck: [], times: [],
  } }],
};

const directory: CircleDirectory = { circle, members, groupMemberIds: members.slice(0, 4).map(member => member.userId),
  currentRound: null, activeRound: null, activeRoundId: null, activeMatchId: null, completedMeetings: 2 };
const connections: Connections = {
  invites: [], allowance: { allowance: 3, used: 0, reserved: 0, available: 3 },
  connections: [{ id: id(200), circleId, member: { userId: id(2), displayName: 'Maya Shah' }, status: 'active',
    acknowledged: true, otherAcknowledged: true, attributionConsent: true, version: 1 }],
};
const memberDetail = (userId: string): MemberDetail | undefined => {
  const member = members.find(entry => entry.userId === userId);
  return member && { ...member, summary: null, evidence: [], connection: connections.connections.find(entry => entry.member.userId === userId) ?? null };
};

export const previewReads: Record<string, unknown> = {
  '/me': me, '/me/avatar': { avatar: ownFace }, '/me/contacts': contacts, '/me/network-activity': network, '/me/placement': { status: 'joined' },
  '/feed': feed, '/inbox': inbox, '/circle': directory, '/connections': connections, '/meet': meet,
  '/applications/me': { membership: me.membership, application: null },
};
const writes: Record<string, unknown> = {
  '/me/profile': me, '/me/creator-map': creatorMap, '/me/contacts': contacts, '/me/contact-socials': [],
  '/me/stanley': { status: 'ready', answer: 'Preview mode: Stanley is offline, so this is a canned reply.' },
  '/me/ask/place': { place: null }, '/me/ask/creators': { creators: matches }, '/me/inspo-suggestions': { status: 'ready', suggestions: matches },
  '/feed/follow': feed, '/feed/checkin': { met: [], nearby: 0, xp: 0 },
};

export const previewRequest: Gateway = async (target, method) => {
  const path = target.split('?')[0];
  const read = method.toUpperCase() === 'GET';
  const handle = new URLSearchParams(target.split('?')[1] ?? '').get('handle') ?? '';
  if (path === '/feed/post') previewPosts++;
  const data = path === '/feed/leaderboard' || path === '/feed/post' ? leaderboard(handle)
    : read && path.startsWith('/matches/') && path.endsWith('/messages') ? (path.includes(chatId) ? thread : { ...thread, messages: [] })
    : read ? previewReads[path] ?? memberDetail(path.replace('/circle/members/', ''))
    // Meet's votes and settings all answer with the whole Meet.
    : writes[path] ?? (path.startsWith('/meet/') && !/\/(calendar|montage)/.test(path) ? meet : undefined);
  return data === undefined ? { error: { code: 'unavailable', message: 'This isn’t available in preview mode.', status: 503 } } : { data };
};
