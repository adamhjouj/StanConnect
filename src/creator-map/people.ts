import type { CreatorMatch, MapProfile } from '../../web/lib/contracts/creator-map';
import type { SocialProfile } from '../../web/lib/contracts/contact-socials';

export type WebContact = { id: string; name: string; profiles?: SocialProfile[]; photoFile?: string };
export type PickedWebContact = WebContact & { photoSource?: string };
export type ContactSearch = { status: 'ready'; profiles: SocialProfile[] } | { status: 'loading' | 'error' | 'unavailable' | 'invalid-name' };
export const unnamedContact = 'Unnamed contact';

export type WebPerson =
  | { id: 'you'; kind: 'you'; profile: MapProfile }
  | { id: string; kind: 'creator'; profile: CreatorMatch }
  | { id: string; kind: 'contact'; profile: MapProfile; contact: WebContact; linkedAvatar?: string };

export const webColors = {
  you: '#a5f0ff',
  creator: '#d0b8ff',
  contact: '#97eed0',
};

export function personLabel(person: WebPerson) {
  if (person.kind === 'you') return 'You';
  return person.profile.name || `@${person.profile.handle}`;
}
