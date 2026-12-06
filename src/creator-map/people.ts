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
export type Cluster = { id: string; place: LngLat; people: WebPerson[] };

/** Where a person floats on the globe. */
export function personPlace(person: WebPerson): LngLat {
  const place = person.kind === 'contact' ? person.contact.place : person.kind === 'you' ? null : person.profile.place;
  // ponytail: you, contacts still being looked up and creators Stanley couldn't place sit in Toronto, the circle's home.
  return place ? [place.lng, place.lat] : TORONTO;
}

/** The name of where a person floats, as the server placed them; Toronto for those it hasn't, as `personPlace` does. */
export function placeName(person: WebPerson) {
  const place = person.kind === 'contact' ? person.contact.place : person.kind === 'you' ? null : person.profile.place;
  return place?.name ?? 'Toronto';
}

/** Degrees between two places, with longitude narrowed by latitude. */
function apart(a: LngLat, b: LngLat) {
  const east = ((a[0] - b[0] + 540) % 360 - 180) * Math.cos(a[1] * Math.PI / 180);
  return Math.hypot(east, a[1] - b[1]);
}

/** Groups people within `degrees` of the first person in each group, so a busy area becomes one pill. */
export function clusterPeople(people: WebPerson[], degrees: number): Cluster[] {
  const clusters: Cluster[] = [];
  for (const person of people) {
    const place = personPlace(person);
    const near = clusters.find(cluster => apart(place, cluster.place) < degrees);
    if (near) near.people.push(person);
    else clusters.push({ id: person.id, place, people: [person] });
  }
  return clusters;
}

/** Everyone else on your web within `degrees` of this person. */
export function nearby(people: WebPerson[], person: WebPerson, degrees: number) {
  const place = personPlace(person);
  return people.filter(other => other.id !== person.id && other.kind !== 'you' && apart(personPlace(other), place) < degrees);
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
