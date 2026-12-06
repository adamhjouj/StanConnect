import { CryptoDigestAlgorithm, digestStringAsync, getRandomBytesAsync } from 'expo-crypto';
import { Platform } from 'react-native';
import { ApiError } from '../api/errors';
import { apiUrl } from '../endpoints';
import { authConfigured, getSession, startDeviceSession, verifyInstagramMagicLink } from './index';
import { createInstagramFlow, type InstagramStatus } from './instagramFlow';
import { secureSessionStorage } from './storage';

const pendingKey = 'stan-connect.instagram';
const inviteKey = 'stan-connect.invite';
const native = Platform.OS !== 'web';

// The attempt lives in localStorage on web, not sessionStorage. sessionStorage belongs to one tab, and Safari can
// bring Instagram's redirect back in another tab or reload a tab it discarded while someone logged in to Instagram,
// so the return would read as expired.
function webStorage() {
  try { return window.localStorage; } catch { return window.sessionStorage; }
}

function instagramApi<T>(action: 'start' | 'resolve' | 'link', body: unknown, token?: string): Promise<T> {
  if (!apiUrl || !authConfigured) {
    return Promise.reject(new ApiError(503, 'setup_required', 'Instagram sign-in is not configured.'));
  }
  return post(apiUrl, action, body, token);
}

async function post<T>(base: string, action: string, body: unknown, token?: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    let response: Response;
    try {
      response = await fetch(`${base}/api/instagram/${action}`, {
        method: 'POST', headers, body: JSON.stringify(body), credentials: 'omit', redirect: 'error', cache: 'no-store', signal: controller.signal,
      });
    } catch {
      throw new ApiError(503, 'unreachable', 'Stan CONNECT could not be reached.');
    }
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload || !Object.hasOwn(payload, 'data')) {
      throw new ApiError(response.ok ? 502 : response.status, payload?.error?.code ?? 'unavailable', 'Instagram sign-in could not be completed.');
    }
    return payload.data as T;
  } finally {
    clearTimeout(timeout);
  }
}

export function instagramFlow(configured: boolean, update: (status: InstagramStatus) => void) {
  return createInstagramFlow({
    platform: native ? 'native' : 'web',
    read: async () => native ? secureSessionStorage.getItem(pendingKey) : webStorage().getItem(pendingKey),
    write: async value => {
      if (native) {
        if (value) await secureSessionStorage.setItem(pendingKey, value);
        else await secureSessionStorage.removeItem(pendingKey);
      } else if (value) webStorage().setItem(pendingKey, value);
      else webStorage().removeItem(pendingKey);
    },
    verifier: async () => {
      if (!configured) throw new ApiError(503, 'setup_required', 'Instagram sign-in is not configured.');
      if (!native && !window.isSecureContext) {
        throw new ApiError(400, 'instagram_https_required', 'Open Stan CONNECT over HTTPS to connect Instagram.');
      }
      const bytes = await getRandomBytesAsync(32);
      return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    },
    sha256: value => digestStringAsync(CryptoDigestAlgorithm.SHA256, value),
    session: async () => (await getSession())?.access_token ?? null,
    startDeviceSession,
    start: body => instagramApi('start', body),
    resolve: body => instagramApi('resolve', body),
    link: (body, token) => instagramApi('link', body, token),
    verifyMagicLink: verifyInstagramMagicLink,
    update,
  });
}

export async function readNativeInvite() {
  const path = await secureSessionStorage.getItem(inviteKey);
  return path && /^\/invite\/[0-9a-f]{64}$/.test(path) ? path : null;
}

export async function writeNativeInvite(path: string | null) {
  if (path && /^\/invite\/[0-9a-f]{64}$/.test(path)) await secureSessionStorage.setItem(inviteKey, path);
  else await secureSessionStorage.removeItem(inviteKey);
}
