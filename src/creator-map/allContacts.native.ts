import { savedLink } from '../../web/lib/contracts/contact-socials';
import type { LinkContact } from '../../web/lib/contracts/contacts';

/** Every named contact in the address book, or null when access was refused. Only names, links and cities leave the device. */
export async function readAllContacts(): Promise<LinkContact[] | null> {
  const { Fields, getContactsAsync, getPermissionsAsync, requestPermissionsAsync } = await import('expo-contacts/legacy');
  const current = await getPermissionsAsync();
  const permission = !current.granted && current.canAskAgain ? await requestPermissionsAsync() : current;
  if (!permission.granted) return null;
  const { data } = await getContactsAsync({ fields: [Fields.Name, Fields.UrlAddresses, Fields.SocialProfiles, Fields.Addresses] });
  return data.flatMap(contact => {
    const name = contact.name?.trim().slice(0, 100);
    if (!contact.id || !name) return [];
    const urls = [...new Set([...contact.socialProfiles ?? [], ...contact.urlAddresses ?? []].flatMap(entry => savedLink(entry) ?? []))].slice(0, 8);
    const address = contact.addresses?.find(entry => entry.city);
    const city = [address?.city, address?.country].filter(Boolean).join(', ').slice(0, 120);
    return [{ id: contact.id.slice(0, 120), name, ...(urls.length ? { urls } : {}), ...(city ? { city } : {}) }];
  });
}
