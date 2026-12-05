import { contactBatches } from '../../web/lib/contracts/contacts';
import { readAllContacts } from './allContacts';

export const linkContactsConsent = 'Link all your contacts? Their names, saved links and cities are sent to Stan CONNECT, and each name is searched on Brave Search and Bluesky to find public socials.';

export async function linkAddressBook(request: (path: string, method: string, body: unknown) => Promise<unknown>) {
  const contacts = await readAllContacts();
  if (!contacts) throw new Error('Allow contacts access in Settings to link your contacts.');
  for (const batch of contactBatches(contacts)) await request('/me/contacts', 'POST', { contacts: batch });
}
