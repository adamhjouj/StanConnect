import { contactBatches, contactMemoryKey, researchLimit, type ContactEdges, type LinkContact } from '../../web/lib/contracts/contacts';
import { demoContacts, demoEnabled } from '../demoFlow';
import { readAllContacts } from './allContacts';

type Request = (path: string, method: string, body: unknown) => Promise<unknown>;

export const linkContactsConsent = 'Link all your contacts? Their names, saved links and cities are sent to Stan CONNECT, and each name is searched on Brave Search and Bluesky to find public socials.';

async function addressBook() {
  const contacts = await readAllContacts();
  if (!contacts) throw new Error('Allow contacts access in Settings to link your contacts.');
  return contacts;
}

/** Links contacts as Contact Edges. With `research`, Stanley looks each one up instead of the quick web lookup. */
export async function linkContacts(request: Request, contacts: LinkContact[], research = false) {
  for (const batch of contactBatches(contacts)) await request('/me/contacts', 'POST', { contacts: batch, ...(research && { research }) });
}

export async function linkAddressBook(request: Request) {
  await linkContacts(request, await addressBook());
}

/**
 * The contacts onboarding offers: every one Stanley has researched for this member before, since linking them again
 * costs him nothing, and, when those are few, the top of the address book by name to make up his usual handful.
 * `others` is the rest of the address book, for the member to search and add from. `limit` is how many they can send:
 * Stanley takes a handful of new people at a time, and anyone he already researched comes on top of that.
 */
// ponytail: Stanley takes one prompt at a time, so only a few new ones go to him at once. Raise the limit once he has a queue of his own.
export async function contactsToOffer(request: Request): Promise<{ offered: LinkContact[]; others: LinkContact[]; limit: number }> {
  if (demoEnabled) {
    const offered = demoContacts();
    return { offered, others: [], limit: offered.length };
  }
  const [book, linked] = await Promise.all([addressBook(), (request('/me/contacts', 'GET', undefined) as Promise<ContactEdges>).catch(() => null)]);
  const known = new Set(linked?.remembered);
  const byName = book.sort((a, b) => a.name.localeCompare(b.name));
  const kept = (contact: LinkContact) => known.has(contactMemoryKey(contact));
  // An address book often holds the same person twice. Remembered research is by name, so one card of each is offered.
  const offered = new Set<string>();
  const remembered = byName.filter(contact => {
    const key = contactMemoryKey(contact);
    return known.has(key) && !offered.has(key) && Boolean(offered.add(key));
  });
  const fresh = byName.filter(contact => !kept(contact));
  const top = fresh.slice(0, Math.max(researchLimit - remembered.length, 0));
  if (!remembered.length && !top.length) throw new Error('Your address book has no named contacts.');
  return { offered: [...remembered, ...top], others: fresh.slice(top.length), limit: remembered.length + researchLimit };
}
