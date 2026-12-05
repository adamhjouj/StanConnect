import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import type { ContactEdges, LinkContact } from '../../web/lib/contracts/contacts';
import { useRuntime } from '../circle/runtime';
import { onPageVisibilityChange, pageVisible } from '../ui/environment';
import { linkContacts } from './linkAddressBook';

let recheck: (() => void) | undefined;

/** Hands the chosen contacts to Stanley and starts watching for what he finds. */
export async function researchContacts(request: Parameters<typeof linkContacts>[0], contacts: LinkContact[]) {
  await linkContacts(request, contacts, true);
  // So the app can say when Stanley gives up on someone.
  if (Platform.OS !== 'web') await Notifications.requestPermissionsAsync().catch(() => {});
  recheck?.();
}

/**
 * Follows Stanley's contact research while the app is open, and notifies once for each contact he gave up on.
 * The server sends a push instead when this phone registered for them, and marks the contact `pushed`.
 */
export function useContactResearch(userId: string | undefined) {
  const { request } = useRuntime();
  useEffect(() => {
    if (!userId || Platform.OS === 'web') return;
    const toldKey = `stan-connect:contacts-not-found:${userId}`;
    let stopped = false;
    let checking = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function check() {
      // A check asked for mid-read runs after it, so contacts linked meanwhile are not missed.
      if (checking) again = true;
      if (checking || stopped || !pageVisible()) return;
      checking = true;
      again = false;
      clearTimeout(timer);
      let waiting = false;
      try {
        // This read also restarts the research after the API restarts.
        const { contacts } = await request<ContactEdges>('/me/contacts');
        waiting = contacts.some(contact => contact.status === 'researching');
        const told: string[] = JSON.parse(await AsyncStorage.getItem(toldKey) ?? '[]');
        const missed = contacts.filter(contact => contact.status === 'failed' && !contact.pushed && !told.includes(contact.id));
        if (missed.length && !stopped) {
          await AsyncStorage.setItem(toldKey, JSON.stringify([...told, ...missed.map(contact => contact.id)].slice(-200)));
          await Notifications.scheduleNotificationAsync({ trigger: null, content: {
            title: 'Stanley couldn’t find a contact',
            body: `Stanley searched for ${missed[0].name}${missed.length > 1 ? ` and ${missed.length - 1} more of your contacts` : ''} and found no public profile he could confirm.`,
          } });
        }
      } catch {
        // Offline or signed out. The next time the app opens checks again.
      }
      checking = false;
      if (again) void check();
      else if (waiting && !stopped) timer = setTimeout(() => void check(), 10_000);
    }

    recheck = () => void check();
    void check();
    const unsubscribe = onPageVisibilityChange(() => void check());
    return () => { stopped = true; clearTimeout(timer); recheck = undefined; unsubscribe(); };
  }, [request, userId]);
}
