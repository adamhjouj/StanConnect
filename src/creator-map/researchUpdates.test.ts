import { expect, test } from 'bun:test';
import type { ContactEdge } from '../../web/lib/contracts/contacts';
import { researchActivity } from './researchUpdates';

const contact = (id: string, name: string, change: Partial<ContactEdge> = {}): ContactEdge => ({
  id, name, handle: null, profiles: [], place: null, avatar: null, status: 'researching', finishedAt: null, pushed: false, attempts: 0, steps: [], ...change });

test('Stanley’s activity names who he is on, who is waiting and what he finished, newest first', () => {
  const step = { kind: 'search' as const, text: 'Searching Instagram for Ada', at: '2026-12-05T09:59:00Z' };
  const instagram = { platform: 'Instagram' as const, account: 'ada', url: 'https://instagram.com/ada' };
  const tiktok = { platform: 'TikTok' as const, account: '@ada', url: 'https://tiktok.com/@ada' };
  const contacts = [
    contact('a', 'Ada', { attempts: 1, steps: [step] }), contact('b', 'Bob'), contact('c', 'Cy'),
    contact('d', 'Dee', { status: 'ready', finishedAt: '2026-12-05T10:00:00Z', profiles: [instagram, tiktok], place: { name: 'Lisbon, Portugal', lat: 38.7, lng: -9.1 } }),
    contact('e', 'Eve', { status: 'failed', finishedAt: '2026-12-05T11:00:00Z' }),
    // Linked through the quick web lookup, so Stanley never touched it.
    contact('f', 'Fay', { status: 'ready' }),
  ];
  const activity = researchActivity({ total: 6, done: 3, contacts, researching: 'a' }, 'Leon')!;
  expect(activity.now).toEqual({ title: 'Learning more about Ada from Leon’s Contacts', detail: 'The last answer wasn’t enough, so he’s searching again.', steps: [step] });
  expect(activity.queued).toEqual(['Bob', 'Cy']);
  expect(activity.finished.map(({ name, found, detail }) => [name, found, detail])).toEqual([
    ['Eve', false, 'No public profile Stanley could confirm'], ['Dee', true, 'Instagram and TikTok · Lisbon, Portugal']]);
  expect(activity.total).toBe(5);

  // A match made on the name alone says so, since a namesake would look the same.
  const named = researchActivity({ total: 1, done: 1, contacts: [{ ...contacts[3], byName: true }], researching: null })!;
  expect(named.finished[0].detail).toBe('Found by name alone, so check it’s them · Instagram and TikTok · Lisbon, Portugal');

  // Before Stanley starts, everyone waits. Once he is done, nothing is "now".
  const waiting = researchActivity({ total: 1, done: 0, contacts: [contact('a', 'A'.repeat(60))], researching: null })!;
  expect(waiting).toMatchObject({ now: { title: 'Getting ready to look up your contacts' }, queued: ['A'.repeat(60)] });
  expect(researchActivity({ total: 1, done: 0, contacts: [contact('a', 'A'.repeat(60))], researching: 'a' })!.now!.title)
    .toBe(`Learning more about ${'A'.repeat(25)}… from your Contacts`);
  expect(researchActivity({ total: 2, done: 2, contacts: contacts.slice(3, 5), researching: null })!.now).toBeNull();
  expect(researchActivity({ total: 1, done: 1, contacts: [contacts[5]], researching: null })).toBeNull();
  expect(researchActivity(undefined)).toBeNull();
});
