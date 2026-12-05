import { expect, test } from 'bun:test';
import { contactBatches } from '../web/lib/contracts/contacts';
import { tieLabel, tieScore } from '../web/lib/contracts/meet';
import { likelyPlace, searchProfiles } from './connections';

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
