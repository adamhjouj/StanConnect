import { stan } from '../ui/theme';
import type { CreatorMatch, MapProfile, Place } from '../../web/lib/contracts/creator-map';
import { TORONTO } from '../globe/scene';
import type { SocialProfile } from '../../web/lib/contracts/contact-socials';

/** `place` and `linked` come from the server: where the contact was placed, and that it was linked with the whole address book. */
export type WebContact = { id: string; name: string; profiles?: SocialProfile[]; photoFile?: string; place?: Place | null;
  avatar?: string | null; linked?: boolean };
export type PickedWebContact = WebContact & { photoSource?: string };
export type ContactSearch = { status: 'ready'; profiles: SocialProfile[] } | { status: 'loading' | 'error' | 'unavailable' | 'invalid-name' };
export const unnamedContact = 'Unnamed contact';

export type WebPerson =
  | { id: 'you'; kind: 'you'; profile: MapProfile }
  | { id: string; kind: 'creator' | 'found'; profile: CreatorMatch }
  | { id: string; kind: 'contact'; profile: MapProfile; contact: WebContact; linkedAvatar?: string };

export const webColors = {
  you: stan.ink,
  creator: stan.accent,
  found: '#8b7fe8',
  contact: stan.faint,
};

export function personLabel(person: WebPerson) {
  if (person.kind === 'you') return 'You';
  return person.profile.name || `@${person.profile.handle}`;
}

export type LngLat = readonly [number, number];
/** People close together. `exact` clusters are at a city; the others are at a country or region, roughly. */
export type Cluster = { id: string; place: LngLat; exact: boolean; people: WebPerson[] };
/** Where someone is: their city (`exact`), or only the country or region they are in, until Stanley finds the city. */
export type Whereabouts = { at: LngLat; exact: boolean; name: string };

/**
 * Where a person floats on the globe, or null while nothing is known: they wait off the globe, counted by the globe's
 * "finding locations" note, rather than piling up somewhere they aren't. You are in Toronto, the circle's home.
 */
export function whereabouts(person: WebPerson): Whereabouts | null {
  if (person.kind === 'you') return { at: TORONTO, exact: true, name: 'Toronto' };
  const place = person.kind === 'contact' ? person.contact.place : person.profile.place;
  if (place) return { at: [place.lng, place.lat], exact: true, name: place.name };
  const area = person.kind === 'contact' ? null : person.profile.area;
  return area ? { at: [area.lng, area.lat], exact: false, name: area.name } : null;
}

/** Where a person floats on the globe, exact or rough, or null while it isn't known. */
export function personPlace(person: WebPerson): LngLat | null {
  return whereabouts(person)?.at ?? null;
}

/** The name of where a person floats: their city, or their country or region while that's all that's known. */
export function placeName(person: WebPerson) {
  return whereabouts(person)?.name ?? null;
}

/** Whether Stanley is still finding where someone is: they have no city yet. */
export function finding(person: WebPerson) {
  return !whereabouts(person)?.exact;
}

/** Degrees between two places, with longitude narrowed by latitude. */
function apart(a: LngLat, b: LngLat) {
  const east = ((a[0] - b[0] + 540) % 360 - 180) * Math.cos(a[1] * Math.PI / 180);
  return Math.hypot(east, a[1] - b[1]);
}

/**
 * Groups people within `degrees` of the first person in each group, so a busy area becomes one pill. People known only
 * roughly group apart from those at a city, so a country's rough centre never pulls in someone who lives near it.
 * People with no whereabouts are left out. `alone` names people who keep a marker of their own, such as one on the move.
 */
export function clusterPeople(people: WebPerson[], degrees: number, alone?: ReadonlySet<string>): Cluster[] {
  const clusters: Cluster[] = [];
  for (const person of people) {
    const where = whereabouts(person);
    if (!where) continue;
    const near = alone?.has(person.id) ? undefined
      : clusters.find(cluster => cluster.exact === where.exact && !alone?.has(cluster.id) && apart(where.at, cluster.place) < degrees);
    if (near) near.people.push(person);
    else clusters.push({ id: person.id, place: where.at, exact: where.exact, people: [person] });
  }
  return clusters;
}

/** Everyone else on your web within `degrees` of this person, by city. */
export function nearby(people: WebPerson[], person: WebPerson, degrees: number) {
  const where = whereabouts(person);
  if (!where?.exact) return [];
  return people.filter(other => {
    const there = whereabouts(other);
    return other.id !== person.id && other.kind !== 'you' && !!there?.exact && apart(there.at, where.at) < degrees;
  });
}

/** The person on your web behind a feed item: matched by Instagram handle first, then by name. */
export function findPerson(people: WebPerson[], { handle, name }: { handle?: string; name?: string }) {
  const account = handle?.replace(/^@/, '').toLowerCase();
  const called = name?.trim().toLowerCase();
  const handles = (person: WebPerson) => person.kind === 'contact'
    ? (person.contact.profiles ?? []).filter(profile => profile.platform === 'Instagram').map(profile => profile.account.toLowerCase())
    : [person.profile.handle.toLowerCase()];
  return people.find(person => person.kind !== 'you' && !!account && handles(person).includes(account))
    ?? people.find(person => person.kind !== 'you' && !!called && person.profile.name?.trim().toLowerCase() === called);
}
