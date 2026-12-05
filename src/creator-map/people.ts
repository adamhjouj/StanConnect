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
  you: '#191635',
  creator: '#5141ca',
  found: '#8b7fe8',
  contact: '#77737f',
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

/** Groups people within `degrees` of the first person in each group, so a busy area becomes one pill. */
export function clusterPeople(people: WebPerson[], degrees: number): Cluster[] {
  const clusters: Cluster[] = [];
  for (const person of people) {
    const [lng, lat] = personPlace(person);
    const near = clusters.find(({ place }) => {
      const east = ((lng - place[0] + 540) % 360 - 180) * Math.cos(lat * Math.PI / 180);
      return Math.hypot(east, lat - place[1]) < degrees;
    });
    if (near) near.people.push(person);
    else clusters.push({ id: person.id, place: [lng, lat], people: [person] });
  }
  return clusters;
}
