import { expect, spyOn, test } from 'bun:test';
import { createClient } from '@supabase/supabase-js';
import { savedLink, socialProfiles } from '../web/lib/contracts/contact-socials';
import { contactBatches } from '../web/lib/contracts/contacts';
import { tieLabel, tieScore } from '../web/lib/contracts/meet';
import { checkResearch, createConnections, likelyPlace, researchPrompt, searchProfiles } from './connections';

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
  expect(first).not.toContain('asked this before');
  expect(researchPrompt(contact, {}, 'The last reply confirmed no public profile.')).toContain('You were asked this before. The last reply confirmed no public profile.');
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
