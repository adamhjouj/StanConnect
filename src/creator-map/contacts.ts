import { secureSessionStorage } from '../auth/storage';
import type { SocialProfile } from '../../web/lib/contracts/contact-socials';
import { copyContactPhoto, deleteContactPhoto } from './contactPhotos';
import type { PickedWebContact, WebContact } from './people';

const storageKey = (userId: string) => `stan-connect.web-contacts.${userId}`;
let writes = Promise.resolve();

async function readContacts(userId: string): Promise<WebContact[]> {
  const value = await secureSessionStorage.getItem(storageKey(userId));
  return value ? JSON.parse(value) as WebContact[] : [];
}

export async function loadContacts(userId: string) {
  await writes;
  return readContacts(userId);
}

function updateContacts(userId: string, change: (contacts: WebContact[]) => WebContact[] | Promise<WebContact[]>) {
  const update = writes.then(async () => {
    const current = await readContacts(userId);
    const next = await change(current);
    if (next === current) return current;
    try {
      if (next.length) await secureSessionStorage.setItem(storageKey(userId), JSON.stringify(next));
      else await secureSessionStorage.removeItem(storageKey(userId));
    } catch (error) {
      deleteReplacedPhotos(userId, next, current);
      throw error;
    }
    deleteReplacedPhotos(userId, current, next);
    return next;
  });
  writes = update.then(() => {}, () => {});
  return update;
}

function deleteReplacedPhotos(userId: string, previous: WebContact[], kept: WebContact[]) {
  const photos = new Set(kept.map(contact => contact.photoFile));
  for (const { photoFile } of previous) {
    if (photoFile && !photos.has(photoFile)) deleteContactPhoto(userId, photoFile);
  }
}

export function saveContact(userId: string, contact: PickedWebContact, remove = false) {
  return updateContacts(userId, async contacts => {
    if (remove) return contacts.filter(entry => entry.id !== contact.id);
    const existing = contacts.find(entry => entry.id === contact.id);
    const photoFile = await copyContactPhoto(userId, contact.photoSource);
    if (!existing) return [...contacts, { id: contact.id, name: contact.name, profiles: contact.profiles, photoFile }];
    return photoFile ? contacts.map(entry => entry === existing ? { ...entry, photoFile } : entry) : contacts;
  });
}

export function toggleContactSocial(userId: string, id: string, profile: SocialProfile) {
  return updateContacts(userId, contacts => contacts.map(contact => {
    if (contact.id !== id) return contact;
    const profiles = contact.profiles ?? [];
    const saved = profiles.some(entry => entry.url === profile.url);
    return { ...contact, profiles: saved ? profiles.filter(entry => entry.url !== profile.url) : [...profiles, profile] };
  }));
}
