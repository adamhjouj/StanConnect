import { expect, test } from 'bun:test';
import type { ContactEdge } from '../../web/lib/contracts/contacts';
import { researchUpdates } from './researchUpdates';

const contact = (id: string, name: string, change: Partial<ContactEdge> = {}): ContactEdge => ({
  id, name, handle: null, profiles: [], place: null, avatar: null, status: 'researching', finishedAt: null, pushed: false, attempts: 0, ...change });

test('Stanley’s updates lead with who he is on, then who is next, then what he finished, newest first', () => {
  const instagram = { platform: 'Instagram' as const, account: 'ada', url: 'https://instagram.com/ada' };
  const contacts = [
    contact('a', 'Ada', { attempts: 1 }), contact('b', 'Bob'), contact('c', 'Cy'),
    contact('d', 'Dee', { status: 'ready', finishedAt: '2026-12-05T10:00:00Z', profiles: [instagram], place: { name: 'Lisbon, Portugal', lat: 38.7, lng: -9.1 } }),
    contact('e', 'Eve', { status: 'failed', finishedAt: '2026-12-05T11:00:00Z' }),
    // Linked through the quick web lookup, so Stanley never touched it.
    contact('f', 'Fay', { status: 'ready' }),
  ];
  const updates = researchUpdates({ total: 6, done: 3, contacts, researching: 'a' }, 'Leon');
  expect(updates.map(update => [update.state, update.title])).toEqual([
    ['working', 'Learning more about Ada from Leon’s Contacts'], ['queued', 'Up next: Bob and Cy'],
    ['missed', 'Couldn’t find Eve'], ['found', 'Found Dee'],
  ]);
  expect(updates[0].detail).toContain('searching again');
  expect(updates[3].detail).toBe('On Instagram · Based in Lisbon, Portugal');
  expect(researchUpdates({ total: 1, done: 0, contacts: [contact('a', 'Ada')], researching: null })[0].title).toBe('Up next: Ada');
  expect(researchUpdates({ total: 1, done: 1, contacts: [contacts[5]], researching: null })).toEqual([]);
  expect(researchUpdates(undefined)).toEqual([]);
});
