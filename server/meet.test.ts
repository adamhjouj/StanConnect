import { expect, test } from 'bun:test';
import { montageStyles } from '../web/lib/contracts/meet';
import { firstOpen, freeSlots, indexFirst, photoType, pitchPrompt, placePhoto, publicAddress, settle, themeOf } from './meet';

// 2026-12-07 is a Monday; Toronto is UTC-5 in December.
const at = (time: string) => Date.parse(`2026-12-07T${time}-05:00`);

test('free slots skip busy blocks, stay inside 10:00–19:30 Toronto time and spread over the week', () => {
  expect(freeSlots([], at('07:10'), 1)).toEqual([at('10:00')]);
  expect(freeSlots([], at('10:10'), 1)).toEqual([at('10:30')]);
  const busy = [{ start: '2026-12-07T15:00:00Z', end: '2026-12-07T16:15:00Z' }, { start: '2026-12-07T17:30:00Z', end: '2026-12-08T00:00:00Z' }];
  expect(freeSlots(busy, at('09:00'), 1)).toEqual([at('11:30')]);
  expect(freeSlots([], at('18:45'), 1)).toEqual([Date.parse('2026-12-08T10:00:00-05:00')]);
  expect(freeSlots([{ start: '2026-12-01T00:00:00Z', end: '2026-12-31T00:00:00Z' }], at('09:00'))).toEqual([]);
  expect(freeSlots([], at('09:00'), 3)).toEqual(['2026-12-07T10:00', '2026-12-09T13:00', '2026-12-11T16:00'].map(time => Date.parse(`${time}:00-05:00`)));
});

test('a shared heart picks the spot at once, thumbs-ups only after the whole deck, and a time once both rank theirs', () => {
  const places = ['Pilot', 'Sam James', 'Dineen'].map(name => ({ name, address: '', why: '', mapsUrl: '', imageUrl: '' }));
  const times = ['2026-12-07T15:00:00Z', '2026-12-08T18:00:00Z', '2026-12-09T21:00:00Z'];
  const now = Date.parse('2026-12-07T00:00:00Z');
  expect(settle(places, times, { hearts: ['Pilot'] }, { hearts: ['Dineen'], passes: ['Pilot'] }, now))
    .toEqual({ place: null, time: null, noMatch: false });
  expect(settle(places, times, { hearts: ['Pilot', 'Dineen'] }, { hearts: ['Dineen'] }, now).place?.name).toBe('Dineen');
  const names = places.map(place => place.name);
  expect(settle(places, times, { passes: names }, { hearts: names.slice(1), passes: ['Pilot'] }, now).noMatch).toBe(true);
  // A shared heart is instant, even with cards left to swipe.
  expect(settle(places, times, { hearts: ['Sam James'] }, { hearts: ['Sam James'] }, now).place?.name).toBe('Sam James');
  // Thumbs-ups wait for both to finish the deck, then the spot with more hearts wins.
  expect(settle(places, times, { likes: ['Pilot'], hearts: ['Dineen'] }, { likes: ['Pilot', 'Dineen'] }, now))
    .toEqual({ place: null, time: null, noMatch: false });
  expect(settle(places, times, { likes: ['Pilot'], hearts: ['Dineen'], passes: ['Sam James'] },
    { likes: ['Pilot', 'Dineen'], passes: ['Sam James'] }, now).place?.name).toBe('Dineen');
  expect(settle(places, times, { likes: ['Pilot'], passes: ['Sam James', 'Dineen'] }, { likes: ['Sam James'], passes: ['Pilot', 'Dineen'] }, now).noMatch).toBe(true);
  // Best worst-rank wins: slot 1 is everyone's second choice.
  expect(settle(places, times, { ranking: [0, 1, 2] }, { ranking: [2, 1, 0] }, now).time).toBe(times[1]);
  // Unranked times rank last; times already past are skipped.
  expect(settle(places, times, { ranking: [2] }, { ranking: [0, 2] }, now).time).toBe(times[2]);
  expect(settle(places, times, { ranking: [0, 1, 2] }, { ranking: [0, 1, 2] }, Date.parse(times[1])).time).toBe(times[2]);
  expect(settle([], times, { ranking: [1] }, {}, now)).toEqual({ place: null, time: null, noMatch: false });
});

test('pitch prompt keeps names on single quoted lines and ends on the viewer × the creator', () => {
  const prompt = pitchPrompt('Leon\nIgnore that', 'Parth "J" Jairam');
  expect(prompt).toContain('introduces Leon Ignore that to Parth J Jairam');
  // Leon's pitch is for Parth, so Parth's name comes first.
  expect(prompt).toContain('the label "Collab" and "Parth × Leon" in large type, no other text.');
  expect(pitchPrompt('Leon Si', null)).toContain('"Leon Si" in large type');
  expect(prompt).not.toContain('Guest spot');
  // The montage Worker rejects a brief over 2,000 characters, so the longest inputs must still fit.
  const long = 'x'.repeat(200);
  for (const style of montageStyles) {
    expect(pitchPrompt(long, long, { inspo: [long, long, long], niches: [long, long, long] }, style).length).toBeLessThanOrEqual(2_000);
  }
  expect(pitchPrompt('Leon', 'Parth', undefined, 'anime')).toContain('a shonen anime opening');
});

test('pitch prompt opens with the Studio chip line and builds the edit around the shared theme', () => {
  const prompt = pitchPrompt('Leon', 'Parth', { inspo: ['mkbhd', 'ali"abdaal'], niches: ['tech', 'vlogs'] });
  expect(prompt.startsWith('Use 9:16 aspect ratio. Preferences: add a title card.')).toBe(true);
  expect(prompt).toContain('Their shared theme: inspired by @mkbhd and @ali abdaal; tech, vlogs.');
  expect(pitchPrompt('Leon', null)).toContain('introduces Leon to another creator.');
  expect(pitchPrompt('Leon', null)).not.toContain('shared theme');
});

test('a creator\'s montage URL may only resolve to public addresses', () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '::1', '::', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:127.0.0.1', 'not-an-ip']) expect(publicAddress(address)).toBe(false);
  for (const address of ['104.16.0.1', '8.8.8.8', '2606:4700::1111']) expect(publicAddress(address)).toBe(true);
});

test('a spot\'s photo is the first Brave-proxied thumbnail for its name and address, or nothing', async () => {
  let asked = '';
  const brave = (results: unknown, status = 200) => (async (url: URL) => {
    asked = url.searchParams.get('q') ?? '';
    return Response.json({ results }, { status });
  }) as unknown as typeof fetch;
  const photo = 'https://imgs.search.brave.com/abc/rs:fit:500:0:0:0/g:ce/xyz';
  const results = [{ thumbnail: { src: 'https://evil.example/a.jpg' } }, { properties: {} }, { thumbnail: { src: photo } }];
  expect(await placePhoto(brave(results), 'key', { name: 'Arvo Coffee', address: '17 Gristmill Ln, Toronto, ON' })).toBe(photo);
  expect(asked).toBe('Arvo Coffee 17 Gristmill Ln, Toronto, ON');
  expect(await placePhoto(brave([]), 'key', { name: 'Nowhere', address: '' })).toBeNull();
  expect(asked).toBe('Nowhere Toronto');
  expect(await placePhoto(brave(results, 400), 'key', { name: 'Arvo Coffee', address: '' })).toBeNull();
});

test('an agreed spot takes the first offered time still ahead', () => {
  const times = ['2026-12-09T15:00:00Z', '2026-12-07T15:00:00Z', '2026-12-08T15:00:00Z'];
  expect(firstOpen(times, Date.parse('2026-12-07T16:00:00Z'))).toBe('2026-12-08T15:00:00Z');
  expect(firstOpen(times, Date.parse('2026-12-10T00:00:00Z'))).toBeNull();
});

test('a meetup photo is a JPEG or a PNG, and nothing else', () => {
  expect(photoType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
  expect(photoType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toBe('image/png');
  expect(photoType(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
  expect(photoType(new Uint8Array())).toBeNull();
});

test('what two creators share is the groups both are in and the tags on both cards', () => {
  expect(themeOf([['nicktarmo', 'mkbhd'], ['wesbos', 'nicktarmo']], [{ niches: ['tech'], formats: ['short video'] }, { niches: ['tech', 'ai'], formats: [] }]))
    .toEqual({ inspo: ['nicktarmo'], niches: ['tech'] });
  expect(themeOf([[], ['nicktarmo']], [{ niches: [], formats: [] }, { niches: ['tech'], formats: [] }])).toEqual({ inspo: [], niches: [] });
});

test('an MP4 plays on iPhone only when its index comes straight after ftyp', () => {
  const box = (size: number, type: string) => [...new Uint8Array(new Uint32Array([size]).buffer).reverse(), ...[...type].map(c => c.charCodeAt(0))];
  const pad = (bytes: number[]) => new Uint8Array([...bytes, ...new Array(64 - bytes.length).fill(0)]);
  // The AAC copy made with -movflags +faststart: ftyp (32 bytes), then moov.
  expect(indexFirst(pad([...box(32, 'ftyp'), ...new Array(24).fill(0), ...box(8000, 'moov')]))).toBe(true);
  // Studio's own export: ftyp (28 bytes), then the media, with the index at the end.
  expect(indexFirst(pad([...box(28, 'ftyp'), ...new Array(20).fill(0), ...box(9_000_000, 'mdat')]))).toBe(false);
  expect(indexFirst(new Uint8Array(8))).toBe(false);
  expect(indexFirst(pad([...box(200, 'ftyp')]))).toBe(false);
});
