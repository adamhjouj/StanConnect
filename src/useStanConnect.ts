import AsyncStorage from '@react-native-async-storage/async-storage';
import { digestStringAsync, CryptoDigestAlgorithm, getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { demoNetwork } from './demo';
import { cityKey, type Meetup, type MeetupAction, type MeetupDraft, type Network, type ProfileDraft } from './model';

const api = process.env.EXPO_PUBLIC_STANCONNECT_API_URL?.trim().replace(/\/+$/, '');
export const isDemo = !api || Platform.OS === 'web';

const emptyNetwork: Network = { profile: null, creators: [], meetups: [] };
type LocalData = { savedIds: string[]; demoProfile?: Network['profile']; demoMeetups?: Meetup[] };

async function namespace() {
  return isDemo || !api ? 'demo' : digestStringAsync(CryptoDigestAlgorithm.SHA256, api);
}

let session: Promise<string> | undefined;

function credential() {
  if (!session) {
    session = (async () => {
      const key = `stanconnect.session.${await namespace()}`;
      const existing = await SecureStore.getItemAsync(key);
      if (existing) return existing;
      const bytes = await getRandomBytesAsync(32);
      const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
      await SecureStore.setItemAsync(key, token);
      return token;
    })().catch((error) => {
      session = undefined;
      throw error;
    });
  }
  return session;
}

async function requestNetwork(path = '/v1/network', method = 'GET', value?: unknown): Promise<Network> {
  const token = await credential();
  let response: Response;
  try {
    response = await fetch(`${api}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: value === undefined ? undefined : JSON.stringify(value),
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new Error('Couldn’t reach the StanConnect server. Check the connection and try again.');
  }

  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new Error(result?.error || 'The StanConnect server couldn’t complete the request.');
  }
  return result;
}

function getDemoNetwork(local: LocalData): Network {
  const profile = local.demoProfile ?? demoNetwork.profile;
  return {
    profile,
    creators: demoNetwork.creators.filter((creator) => cityKey(creator.city) === cityKey(profile?.city ?? '')),
    meetups: local.demoMeetups ?? [],
  };
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

export function useStanConnect() {
  const [network, setNetwork] = useState<Network>(isDemo ? demoNetwork : emptyNetwork);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingMutation = useRef(false);
  const requestNumber = useRef(0);
  const local = useRef<LocalData>({ savedIds: [] });
  const localKey = useRef('');
  const writeQueue = useRef(Promise.resolve());

  const refresh = useCallback(async () => {
    if (isDemo || pendingMutation.current) return;
    const requestId = ++requestNumber.current;
    setRefreshing(true);
    try {
      const result = await requestNetwork();
      if (requestNumber.current === requestId) {
        setNetwork(result);
        setError(null);
      }
    } catch (cause) {
      if (requestNumber.current === requestId) setError(message(cause));
    } finally {
      if (requestNumber.current === requestId) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const key = `@stanconnect/${await namespace()}`;
        const data = await AsyncStorage.getItem(key);
        if (!mounted) return;
        localKey.current = key;
        local.current = data ? JSON.parse(data) : { savedIds: [] };
        setSavedIds(local.current.savedIds);
        if (isDemo) setNetwork(getDemoNetwork(local.current));
      } catch (cause) {
        if (mounted) setError(message(cause));
      }
      if (mounted && !isDemo) await refresh();
      if (mounted) setReady(true);
    }

    void load();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active' && localKey.current) void refresh();
    });
    return () => {
      mounted = false;
      requestNumber.current += 1;
      listener.remove();
    };
  }, [refresh]);

  function updateLocal(update: (previous: LocalData) => LocalData) {
    const nextWrite = writeQueue.current.then(async () => {
      if (!localKey.current) throw new Error('Couldn’t open local storage.');
      const next = update(local.current);
      await AsyncStorage.setItem(localKey.current, JSON.stringify(next));
      local.current = next;
      setSavedIds(next.savedIds);
      if (isDemo) setNetwork(getDemoNetwork(next));
    });
    writeQueue.current = nextWrite.catch(() => {});
    return nextWrite;
  }

  async function mutate(path: string, method: string, value: unknown) {
    if (pendingMutation.current) throw new Error('Wait for the current update to finish.');
    pendingMutation.current = true;
    requestNumber.current += 1;
    setRefreshing(false);
    try {
      setNetwork(await requestNetwork(path, method, value));
      setError(null);
    } finally {
      pendingMutation.current = false;
    }
  }

  function saveProfile(profile: ProfileDraft) {
    if (!isDemo) return mutate('/v1/profile', 'PUT', profile);
    return updateLocal((previous) => ({ ...previous, demoProfile: { ...profile, id: 'demo-profile' } }));
  }

  function toggleSaved(id: string) {
    return updateLocal((previous) => ({
      ...previous,
      savedIds: previous.savedIds.includes(id)
        ? previous.savedIds.filter((value) => value !== id)
        : [...previous.savedIds, id],
    }));
  }

  async function submitMeetup(draft: MeetupDraft) {
    if (!isDemo) return mutate('/v1/meetups', 'POST', draft);
    const creator = demoNetwork.creators.find((item) => item.id === draft.recipientId);
    if (!creator) throw new Error('This profile is unavailable.');
    return updateLocal((previous) => {
      const meetups = previous.demoMeetups ?? [];
      if (meetups.some((meetup) => meetup.id === draft.id)) return previous;
      return {
        ...previous,
        demoMeetups: [{
          ...draft, senderId: 'demo-profile', other: creator, status: 'pending',
        }, ...meetups],
      };
    });
  }

  function updateMeetup(id: string, action: MeetupAction) {
    if (!isDemo) return mutate(`/v1/meetups/${id}`, 'PATCH', { action });
    return updateLocal((previous) => ({
      ...previous,
      demoMeetups: previous.demoMeetups?.map((meetup) => meetup.id === id ? { ...meetup, status: 'cancelled' } : meetup),
    }));
  }

  return { network, savedIds, ready, refreshing, error, refresh, saveProfile, toggleSaved, submitMeetup, updateMeetup };
}
