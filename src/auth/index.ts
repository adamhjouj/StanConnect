import 'react-native-url-polyfill/auto';
import { createClient, processLock, type AuthError, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { ApiError } from '../api/errors';
import { secureSessionStorage } from './storage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const authConfigured = Boolean(url && key);
let client: SupabaseClient | undefined;

function auth() {
  if (!url || !key) throw new ApiError(503, 'setup_required', 'Stan Connect authentication is not configured.');
  if (!client) {
    const native = Platform.OS !== 'web';
    const supabase = createClient(url, key, { auth: {
      ...(native ? { storage: secureSessionStorage, lock: processLock } : {}),
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    } });
    if (native) {
      AppState.addEventListener('change', (state) => {
        if (state === 'active') void supabase.auth.startAutoRefresh();
        else void supabase.auth.stopAutoRefresh();
      });
      if (AppState.currentState === 'background' || AppState.currentState === 'inactive') {
        void supabase.auth.stopAutoRefresh();
      }
    }
    client = supabase;
  }
  return client.auth;
}

function authFailure(error: AuthError, message: string) {
  if (error.status === 429) return new ApiError(429, 'rate_limited', 'Wait before requesting another code.');
  if (error.status === undefined || error.status >= 500) return new ApiError(503, 'unavailable', message);
  return new ApiError(422, 'invalid_input', message);
}

function normalizedEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  if (normalized.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized)) {
    throw new ApiError(422, 'invalid_input', 'Enter a valid email address.');
  }
  return normalized;
}

export async function sendOtp(email: string, shouldCreateUser = false): Promise<void> {
  const { error } = await auth().signInWithOtp({ email: normalizedEmail(email), options: { shouldCreateUser } });
  if (error) throw authFailure(error, 'The code could not be sent. Check the address and try again.');
}

export async function verifyOtp(email: string, token: string): Promise<void> {
  if (!/^\d{6}$/.test(token.trim())) throw new ApiError(422, 'invalid_input', 'Enter the six-digit code from your email.');
  const { data, error } = await auth().verifyOtp({ email: normalizedEmail(email), token: token.trim(), type: 'email' });
  if (error) throw authFailure(error, 'The code is invalid or has expired. Request another code and try again.');
  if (!data.session || !data.user?.email_confirmed_at) {
    throw new ApiError(401, 'unauthenticated', 'The email address still needs to be verified.');
  }
}

export async function verifyInstagramMagicLink(tokenHash: string): Promise<void> {
  const { data, error } = await auth().verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
  if (error) throw authFailure(error, 'This Instagram sign-in could not be verified. Try again.');
  if (!data.session || !data.user) throw new ApiError(401, 'unauthenticated', 'The session could not be restored.');
}

export async function getSession(): Promise<Session | null> {
  const { data, error } = await auth().getSession();
  if (error?.code === 'session_not_found' || error?.code === 'refresh_token_not_found') return null;
  if (error) throw authFailure(error, 'The session could not be restored. Sign in again.');
  return data.session;
}

export function subscribeAuth(listener: (session: Session | null) => void): () => void {
  const { data } = auth().onAuthStateChange((_event, session) => listener(session));
  return () => data.subscription.unsubscribe();
}

export async function signOut(): Promise<void> {
  const { error } = await auth().signOut({ scope: 'local' });
  if (error) throw authFailure(error, 'Sign-out could not be completed. Try again.');
}

export function inviteTokenFromUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol === 'stanconnect:' && url.hostname === 'invite') {
      return /^\/([0-9a-f]{64})\/?$/.exec(url.pathname)?.[1] ?? null;
    }
    if (url.protocol === 'https:' || url.protocol === 'http:' || url.protocol === 'exp:') {
      return /(?:^\/|\/--\/)invite\/([0-9a-f]{64})\/?$/.exec(url.pathname)?.[1] ?? null;
    }
  } catch {
    return null;
  }
  return null;
}
