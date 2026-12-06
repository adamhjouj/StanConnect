import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { authConfigured, memberDatabase } from '../auth';
import { demoEnabled } from '../demoFlow';
import { pageVisible } from '../ui/environment';

/**
 * One notification: from the server's queue (`serverId`), or from the app itself, such as Stanley finishing. `about` is
 * the member it is about, such as the newcomer in "Leon just joined @nicktarmo’s Inspo Group".
 */
export type AppNotification = {
  id: string; title: string; body: string; path: string | null; at: string; read: boolean; serverId?: number; about?: string | null;
};

type Row = { id: number; title: string; body: string; path: string; created_at: string; read: boolean; about?: string | null };
type State = { items: AppNotification[]; banners: AppNotification[] };

const EVERY = 4_000;
// A notification that arrived while the app was away gets a banner when it comes back, if it is this fresh.
const FRESH = 2 * 60_000;

let state: State = { items: [], banners: [] };
const listeners = new Set<() => void>();
const readHere = new Set<string>();
let localCount = 0;

function update(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const snapshot = () => state;

/** The list under the bell, newest first, and the banners waiting to drop in from the top. */
export function useNotifications() {
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  return { ...current, unread: current.items.filter(item => !item.read).length };
}

const newestFirst = (first: AppNotification, second: AppNotification) => Date.parse(second.at) - Date.parse(first.at);

/** Shows a notification from the app itself: a banner now, and a row under the bell. */
export function notify({ title, body, path = null }: { title: string; body: string; path?: string | null }) {
  const item: AppNotification = { id: `local:${Date.now()}:${localCount++}`, title, body, path, at: new Date().toISOString(), read: false };
  update({ items: [item, ...state.items].slice(0, 60), banners: [...state.banners, item].slice(-3) });
}

/**
 * Where tapping a notification goes. Only the database's group-join trigger names who a notification is about, so one
 * with `about` that opens Meet is "X just joined your Inspo Group": it opens X's montage, with Want to meet and Skip.
 */
export function notificationPath(item: AppNotification) {
  return item.about && item.path === '/meet' && /^[0-9a-f-]{36}$/.test(item.about) ? `/meet/newcomer/${item.about}` : item.path;
}

export function dismissBanner(id: string) {
  update({ banners: state.banners.filter(banner => banner.id !== id) });
}

/** Marks one read, as opening it from a banner or the list does. */
export function markRead(id: string) {
  readHere.add(id);
  update({ items: state.items.map(item => item.id === id ? { ...item, read: true } : item) });
}

/** Marks everything read, as looking at the list does, here and on the server. */
export function markAllRead() {
  state.items.forEach(item => readHere.add(item.id));
  const through = Math.max(0, ...state.items.map(item => item.serverId ?? 0));
  update({ items: state.items.map(item => ({ ...item, read: true })) });
  if (through && authConfigured && !demoEnabled) {
    void Promise.resolve(memberDatabase().rpc('sc_read_notifications', { p_through: through })).catch(() => {});
  }
}

/**
 * Follows the signed-in member's notifications while the app is open, every few seconds, and drops each new one in as
 * a banner. What was already there when the app opened only shows under the bell.
 */
export function useNotificationFeed(userId: string | undefined) {
  useEffect(() => {
    if (!userId || demoEnabled || !authConfigured) return;
    update({ items: state.items.filter(item => item.serverId === undefined), banners: [] });
    let stopped = false;
    let newest: number | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let polling = false;

    async function poll() {
      if (stopped || polling) return;
      polling = true;
      clearTimeout(timer);
      try {
        if (pageVisible()) {
          const { data, error } = await memberDatabase().rpc('sc_my_notifications', { p_limit: 40 });
          if (!stopped && !error && Array.isArray(data)) receive(data as Row[]);
        }
      } catch {
        // Offline, or the server doesn't have notifications yet. The next round tries again.
      } finally {
        polling = false;
        if (!stopped) timer = setTimeout(() => void poll(), EVERY);
      }
    }

    function receive(rows: Row[]) {
      const items = rows.map((row): AppNotification => ({
        id: `server:${row.id}`, serverId: row.id, title: row.title, body: row.body, path: row.path, at: row.created_at,
        about: row.about ?? null, read: row.read || readHere.has(`server:${row.id}`),
      }));
      const fresh = newest === null ? [] : items
        .filter(item => item.serverId! > newest! && !item.read && Date.now() - Date.parse(item.at) < FRESH).reverse();
      newest = Math.max(newest ?? 0, ...rows.map(row => row.id));
      const local = state.items.filter(item => item.serverId === undefined);
      update({ items: [...items, ...local].sort(newestFirst).slice(0, 60), banners: [...state.banners, ...fresh].slice(-3) });
    }

    void poll();
    const change = AppState.addEventListener('change', next => { if (next === 'active') void poll(); });
    return () => { stopped = true; clearTimeout(timer); change.remove(); };
  }, [userId]);
}

/** When it happened, as iOS writes it on a notification: "now", "5m ago", "2h ago", then the day. */
export function notificationTime(at: string, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(at)) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(at).toLocaleDateString(undefined, { weekday: 'short' });
}
