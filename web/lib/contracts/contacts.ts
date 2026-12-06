import { z } from 'zod';
import { socialProfiles, type SocialProfile } from './contact-socials';
import type { Place } from './creator-map';

const id = z.string().min(1).max(120);
const contact = z.strictObject({
  id,
  name: z.string().trim().min(1).max(100),
  /** Social and website links saved on the contact card. */
  urls: z.array(z.string().max(512)).max(8).optional(),
  /** The city on the contact card, when it has an address. */
  city: z.string().trim().min(1).max(120).optional(),
});
/** How many contacts one person can have waiting on Stanley. He takes one prompt at a time, for everyone. */
export const researchLimit = 8;
// The API reads at most 16 KB a request, so the device links its address book a batch at a time.
export const contactsLinkInput = z.strictObject({
  contacts: z.array(contact).min(1).max(40),
  /** Stanley researches these contacts, up to `researchLimit`. Without it they get the quick web lookup. */
  research: z.boolean().optional(),
});
/** Unlinks one contact, or every contact when `id` is left out. */
export const contactsUnlinkInput = z.strictObject({ id: id.optional() });

export type LinkContact = z.infer<typeof contact>;
export const researchStepKinds = ['search', 'read', 'found', 'unsure', 'check', 'retry'] as const;
/** One line of the progress feed for a contact Stanley researches: what he was doing or what he found. */
export type ResearchStep = { kind: typeof researchStepKinds[number]; text: string; at: string };
/**
 * A Contact Edge: someone in your address book. `pending` until the background worker has looked them up, or
 * `researching` while Stanley does. `failed` when Stanley gave up; `pushed` says a push already told you so.
 */
export type ContactEdge = {
  id: string; name: string; handle: string | null; profiles: SocialProfile[]; place: Place | null; avatar: string | null;
  status: 'pending' | 'researching' | 'ready' | 'failed'; finishedAt: string | null; pushed: boolean;
  /** Prompts Stanley has already used on this contact. */
  attempts: number;
  /** The progress feed, oldest first. Empty for contacts Stanley never researched. */
  steps: ResearchStep[];
  /** Stanley matched them on the name alone, which a namesake could also fit. The member should check it is them. */
  byName?: boolean;
};
/**
 * What Stanley's research of a contact is remembered under: the name and the links saved on the card, which is all he
 * is given. A device's contact ID is left out, so research done from one device or by an operator is found from another.
 */
export function contactMemoryKey(contact: Pick<LinkContact, 'name' | 'urls'>) {
  const links = socialProfiles(contact.urls ?? []).map(profile => profile.url).sort().join(',');
  return `${contact.name.trim().toLowerCase().replace(/\s+/g, ' ')}|${links}`.slice(0, 120);
}

/**
 * `researching` is the contact Stanley is on now. `remembered` holds the memory key (`contactMemoryKey`) of every
 * contact he has researched for this member before, linked or not: linking one of those again brings back what he found.
 */
export type ContactEdges = { total: number; done: number; contacts: ContactEdge[]; researching: string | null; remembered?: string[] };

/** Splits contacts into requests that fit the API's body limit. */
export function contactBatches(contacts: LinkContact[], maxBytes = 12_000): LinkContact[][] {
  const batches: LinkContact[][] = [];
  let size = 0;
  for (const entry of contacts) {
    const bytes = JSON.stringify(entry).length * 3;
    const last = batches.at(-1);
    if (!last || last.length >= 40 || size + bytes > maxBytes) {
      batches.push([entry]);
      size = bytes;
    } else {
      last.push(entry);
      size += bytes;
    }
  }
  return batches;
}
