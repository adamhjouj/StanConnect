import { expect, test } from 'bun:test';
import type { ContactEdges } from '../web/lib/contracts/contacts';
import type { Meet } from '../web/lib/contracts/meet';
import { meSchema } from '../web/lib/contracts/member';
import { demoContacts, demoEnabled, demoHome, demoLink, demoNote, demoOnboarding, demoRequest, demoSignIn, demoSignOut, demoSwitch, demoUserId, enterDemo, saveDemoOnboarding } from './demoFlow';

const ask = async <T>(path: string, method = 'GET', body?: unknown) => {
  const reply = await demoRequest(path, method, body);
  if ('error' in reply) throw new Error(reply.error.code);
  return reply.data as T;
};

test('test mode requires explicit entry and sign-out disables it', async () => {
  expect(demoEnabled).toBe(false);
  expect(demoUserId()).toBeNull();
  expect(await demoRequest('/me', 'GET')).toHaveProperty('error.code', 'unauthenticated');

  enterDemo();
  expect(demoEnabled).toBe(true);
  expect(meSchema.parse(await ask('/me')).profile?.displayName).toBe('Leon');
  enterDemo();
  expect(meSchema.parse(await ask('/me')).profile?.displayName).toBe('Leon');

  demoSignOut();
  expect(demoEnabled).toBe(false);
  expect(demoUserId()).toBeNull();
  demoLink('stanconnect://demo/reset');
});

// The steps of .maestro/demo.yaml, as the requests the screens send.
test('the demo script runs from sign-in to a confirmed meetup', async () => {
  expect(await demoRequest('/me', 'GET')).toHaveProperty('error.code', 'unauthenticated');

  demoSignIn();
  const leon = meSchema.parse(await ask('/me'));
  expect(leon.profile?.displayName).toBe('Leon');
  expect(demoHome()).toBe('/onboarding');
  expect(demoOnboarding(leon.userId).step).toBe('contacts');
  await ask('/me/contacts', 'POST', { contacts: demoContacts(), research: true });
  expect((await ask<ContactEdges>('/me/contacts')).total).toBe(6);
  for (const handle of ['mkbhd', 'petermckinnon']) await ask('/feed/follow', 'PUT', { handle, following: true });
  saveDemoOnboarding(leon.userId, { step: 'complete', inspirations: ['mkbhd', 'petermckinnon'] });
  expect(demoHome()).toBe('/web');

  // Parth has never signed in on this phone, so he lands on Welcome first.
  demoSwitch('parth');
  expect(demoUserId()).toBeNull();
  demoSignIn();
  expect(demoNote()).toMatchObject({ title: 'Leon just joined @mkbhd’s Inspo Group', path: `/meet/newcomer/${leon.userId}` });
  let meet = await ask<Meet>('/meet');
  expect(meet.suggested?.[0]).toMatchObject({ name: 'Leon', group: 'mkbhd' });
  meet = await ask<Meet>(`/meet/${leon.userId}`, 'PUT', { want: true });
  expect(meet.suggested).toEqual([]);
  expect(meet.sent).toEqual([leon.userId]);
  const parth = demoUserId()!;

  demoSwitch('leon');
  expect(demoNote()?.title).toBe('Parth wants to meet you');
  expect(demoNote()?.body).toContain('anime');
  expect((await ask<Meet>('/meet')).received[0].name).toBe('Parth');
  meet = await ask<Meet>(`/meet/${parth}`, 'PUT', { want: true });
  expect(meet.matches[0].plan).toBeNull();
  expect(await ask('/meet/calendar', 'POST', { challenge: 'x' })).toEqual({ url: null });
  expect((await ask<Meet>('/meet')).matches[0].partnerReady).toBe(false);

  demoSwitch('parth');
  expect(demoNote()?.title).toBe('Leon wants to meet you too');
  await ask('/meet/calendar', 'POST', { challenge: 'x' });
  meet = await ask<Meet>('/meet');
  expect(meet.matches[0].plan?.deck.map(spot => spot.name)).toEqual(['Lazy Barista', 'Balzac’s Distillery District', 'Stan HQ']);
  for (const [name, vote] of [['Lazy Barista', 'pass'], ['Balzac’s Distillery District', 'pass'], ['Stan HQ', 'heart']]) {
    meet = await ask<Meet>(`/meet/${leon.userId}/place`, 'PUT', { name, vote });
  }
  expect(meet.matches[0].plan).toMatchObject({ status: 'choosing', place: null, deck: [] });
  meet = await ask<Meet>(`/meet/${leon.userId}/times`, 'PUT', { ranking: [0, 1, 2] });
  expect(meet.matches[0].plan?.partner.ranked).toBe(false);

  demoSwitch('leon');
  for (const [name, vote] of [['Lazy Barista', 'pass'], ['Balzac’s Distillery District', 'pass'], ['Stan HQ', 'heart']]) {
    meet = await ask<Meet>(`/meet/${parth}/place`, 'PUT', { name, vote });
  }
  expect(meet.matches[0].plan).toMatchObject({ status: 'choosing', place: { name: 'Stan HQ' } });
  meet = await ask<Meet>(`/meet/${parth}/times`, 'PUT', { ranking: [0, 1, 2] });
  expect(meet.matches[0].plan).toMatchObject({ status: 'planned', place: { name: 'Stan HQ' } });
  expect(meet.matches[0].plan?.startAt).toBe(meet.matches[0].plan?.times[0]);
  expect(meet.badge).toBe(0);
});

test('Stanley finishes the contacts one at a time', async () => {
  demoSwitch('leon');
  const edges = await ask<ContactEdges>('/me/contacts', 'POST', { contacts: demoContacts(), research: true });
  expect(edges).toMatchObject({ total: 6, done: 0, researching: 'demo-contact-1' });
  await new Promise(done => setTimeout(done, 2600));
  const later = await ask<ContactEdges>('/me/contacts');
  expect(later.done).toBe(1);
  expect(later.contacts[0]).toMatchObject({ status: 'ready', place: { name: 'London' }, handle: 'amara.designs' });
});
