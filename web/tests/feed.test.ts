import { expect, test } from 'bun:test';
import { createCreatorFeed } from '../../server/feed';
import { CACHED_MS, createStanleyCache } from '../../server/stanleyCache';

test('feed keeps each creator’s latest Reel, recent videos and Stanley’s description and group type', async () => {
  let fetchCount = 0;
  const fetchMedia = Object.assign(async (input: RequestInfo | URL) => {
    fetchCount++;
    const account = String(input).includes('street.photo') ? 'street.photo' : 'cutroom';
    const latest = account === 'street.photo';
    return Response.json({ business_discovery: {
      username: account,
      profile_picture_url: latest ? 'https://scontent.cdninstagram.com/zine.jpg' : 'https://cdninstagram.com.invalid.example/photo.jpg',
      media: { data: [
        {
          id: account, media_type: latest ? 'VIDEO' : 'IMAGE', media_product_type: latest ? 'REELS' : 'FEED',
          permalink: 'https://www.instagram.com/p/sample/?utm_source=test',
          media_url: latest ? 'https://scontent.cdninstagram.com/reel.mp4?token=fixture' : 'https://scontent.cdninstagram.com/photo.jpg',
          timestamp: latest ? '2026-01-02T21:00:00+0000' : '2026-01-02T20:00:00Z',
          caption: latest ? 'Folding a photo zine' : null,
        },
        ...(latest ? [1, 2, 3].map(number => ({
          id: `photo-${number}`, media_type: 'IMAGE', permalink: `https://www.instagram.com/p/photo${number}/`,
          timestamp: `2026-01-03T0${number}:00:00Z`,
        })) : [{
          id: 'untrusted-video', media_type: 'VIDEO', permalink: 'https://www.instagram.com/p/untrustedVideo/',
          timestamp: '2026-01-02T19:00:00Z', media_url: 'https://cdninstagram.com.invalid.example/video.mp4',
        }]),
        {
          id: 'untrusted-link', media_type: 'VIDEO', permalink: 'https://invalid.example/reel/sample/',
          timestamp: '2026-01-03T21:00:00Z',
        },
      ] },
    } });
  }, { preconnect: fetch.preconnect });
  const reply = Promise.withResolvers<string>();
  let prompt = '';
  const { feed } = createCreatorFeed({ version: 'v27.0', accountId: '123', accessToken: 'fixture' }, { apiKey: 'fixture' },
    fetchMedia, request => { prompt = request; return reply.promise; });
  const groups = { homeGroup: 'cutroom', followed: ['cutroom', 'street.photo'], discover: [] };

  const first = await feed(groups);
  expect(first.followed.map(group => group.handle)).toEqual(['street.photo', 'cutroom']);
  expect(first.followed[0].posts.map(post => post.id)).toEqual(['street.photo']);
  expect(first.followed[0].knownFor).toBeNull();
  expect(first.followed[0].avatar).toBe('https://scontent.cdninstagram.com/zine.jpg');
  expect(first.followed[0].latestReel?.preview).toEqual({ status: 'pending' });
  expect(first.followed[0].latestReel?.videoUrl).toBe('https://scontent.cdninstagram.com/reel.mp4?token=fixture');
  expect(first.followed[1].avatar).toBeNull();
  expect(first.followed[1].latestReel).toBeNull();
  expect(first.followed[1].posts.map(post => post.videoUrl)).toEqual([null]);
  expect(prompt).toContain('Folding a photo zine');
  expect(prompt).not.toContain('invalid.example');

  reply.resolve(JSON.stringify({
    videos: [{ id: 'street.photo', source: 'caption', text: 'Learn to fold a photo zine.' }],
    creators: [{ handle: 'street.photo', knownFor: 'Weekly zine builds' }],
  }));
  await reply.promise;
  const next = await feed(groups);
  expect(next.followed[0].latestReel?.url).toBe('https://www.instagram.com/p/sample/');
  expect(next.followed[0].latestReel?.preview).toEqual({
    status: 'ready', source: 'caption', text: 'Learn to fold a photo zine.',
  });
  expect(next.followed[0].knownFor).toBe('Weekly zine builds');
  expect(next.followed[1].knownFor).toBeNull();
  expect(fetchCount).toBe(2);
});

test('a new Inspo Group populates while its posts load in the background', async () => {
  const media = Promise.withResolvers<Response>();
  const fetchMedia = Object.assign(() => media.promise, { preconnect: fetch.preconnect });
  const { feed } = createCreatorFeed({ version: 'v27.0', accountId: '123', accessToken: 'fixture' }, undefined, fetchMedia);
  const groups = { homeGroup: null, followed: ['slow.creator'], discover: [] };

  expect((await feed(groups)).followed[0]).toMatchObject({ handle: 'slow.creator', mediaStatus: 'pending', posts: [] });
  media.resolve(Response.json({ business_discovery: { username: 'slow.creator', media: { data: [] } } }));
  await Bun.sleep(0);
  expect((await feed(groups)).followed[0].mediaStatus).toBe('ready');
});

test('network activity combines recent public videos, excludes your own handle, and reuses group media', async () => {
  const lookedUp: string[] = [];
  const now = Date.now();
  const fetchMedia = Object.assign(async (input: RequestInfo | URL) => {
    const fields = new URL(input.toString()).searchParams.get('fields') ?? '';
    const handle = fields.split('(')[1].split(')')[0];
    lookedUp.push(handle);
    const post = (id: string, age: number, media_type = 'VIDEO') => ({
      id, permalink: `https://www.instagram.com/p/${id}/`, media_type,
      timestamp: new Date(now - age).toISOString(),
    });
    return Response.json({ business_discovery: {
      username: handle,
      media: { data: [post(handle, handle === 'contact' ? 60_000 : 120_000), post('old', 31 * 86_400_000), post('photo', 1000, 'IMAGE')] },
    } });
  }, { preconnect: fetch.preconnect });
  const { feed, activity } = createCreatorFeed({ version: 'v27.0', accountId: '123', accessToken: 'fixture' }, undefined, fetchMedia);
  await feed({ homeGroup: 'group', followed: ['group'], discover: [] });
  const result = await activity(['group', 'CONTACT', 'contact', 'inspo', 'me'], 'ME');
  expect(result.status).toBe('ready');
  expect(result.videos.map(video => video.handle)).toEqual(['contact', 'group', 'inspo']);
  expect(lookedUp).toEqual(['group', 'contact', 'inspo']);
});

test('network activity loads more than one batch without unbounded Instagram requests', async () => {
  const lookedUp: string[] = [];
  const fetchMedia = Object.assign(async (input: RequestInfo | URL) => {
    const fields = new URL(input.toString()).searchParams.get('fields') ?? '';
    const handle = fields.split('(')[1].split(')')[0];
    lookedUp.push(handle);
    return Response.json({ business_discovery: { username: handle, media: { data: [] } } });
  }, { preconnect: fetch.preconnect });
  const { activity } = createCreatorFeed({ version: 'v27.0', accountId: '123', accessToken: 'fixture' }, undefined, fetchMedia);
  const handles = Array.from({ length: 12 }, (_, index) => `creator${index}`);
  expect((await activity(handles, null)).status).toBe('pending');
  expect(lookedUp).toHaveLength(8);
  expect(await activity(handles, null)).toEqual({ status: 'ready', videos: [] });
  expect(lookedUp).toEqual(handles);
});

test('after a restart, Stanley’s descriptions come back from the Stanley cache in half a second, except Anthony Sistilli’s', async () => {
  const kept = new Map<string, string>();
  const worker = (async (input: URL, init?: RequestInit) => {
    const key = decodeURIComponent(input.pathname.slice('/kv/'.length));
    if (init?.method === 'PUT') { kept.set(key, init.body as string); return new Response(null, { status: 204 }); }
    return kept.has(key) ? new Response(kept.get(key)) : new Response(null, { status: 404 });
  }) as typeof fetch;
  const fetchMedia = Object.assign(async (input: RequestInfo | URL) => {
    const account = String(input).includes('asistilli') ? 'asistilli' : 'nicktarmo';
    return Response.json({ business_discovery: { username: account, media: { data: [{
      id: `${account}-reel`, media_type: 'VIDEO', media_product_type: 'REELS', permalink: `https://www.instagram.com/reel/${account}/`,
      timestamp: '2026-12-05T21:00:00Z', caption: `${account} builds in public`,
    }] } } });
  }, { preconnect: fetch.preconnect });
  const groups = { homeGroup: 'nicktarmo', followed: ['nicktarmo', 'asistilli'], discover: [] };
  const answer = JSON.stringify({
    videos: [{ id: 'nicktarmo-reel', source: 'caption', text: 'Nick builds Stan.' }, { id: 'asistilli-reel', source: 'caption', text: 'Anthony codes.' }],
    creators: [{ handle: 'nicktarmo', knownFor: 'Day 1 of building' }, { handle: 'asistilli', knownFor: 'Coding interviews' }],
  });
  const discovery = { version: 'v27.0', accountId: '123', accessToken: 'fixture' };

  const prompts: string[] = [];
  const before = createCreatorFeed(discovery, { apiKey: 'fixture' }, fetchMedia, async prompt => { prompts.push(prompt); return answer; },
    createStanleyCache('http://stanley-cache.internal', worker));
  await before.feed(groups);
  await Bun.sleep(10);
  expect([...kept.keys()].sort()).toEqual(['known-for:nicktarmo', 'video:nicktarmo:nicktarmo-reel:' + Bun.hash('nicktarmo builds in public')]);

  // A new process: nothing in memory. Nick's video is described from the cache; Anthony's goes to Stanley again.
  const asked: string[] = [];
  const after = createCreatorFeed(discovery, { apiKey: 'fixture' }, fetchMedia, async prompt => { asked.push(prompt); return new Promise<string>(() => {}); },
    createStanleyCache('http://stanley-cache.internal', worker));
  const started = performance.now();
  const shown = await after.feed(groups);
  expect(performance.now() - started).toBeGreaterThanOrEqual(CACHED_MS - 5);
  const nick = shown.followed.find(group => group.handle === 'nicktarmo')!;
  const anthony = shown.followed.find(group => group.handle === 'asistilli')!;
  expect(nick.latestReel?.preview).toEqual({ status: 'ready', source: 'caption', text: 'Nick builds Stan.' });
  expect(nick.knownFor).toBe('Day 1 of building');
  expect(anthony.latestReel?.preview).toEqual({ status: 'pending' });
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain('asistilli builds in public');
  expect(asked[0]).not.toContain('nicktarmo builds in public');
});
