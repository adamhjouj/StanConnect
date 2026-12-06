import 'react-native-url-polyfill/auto';
import { createClient, processLock, type AuthError, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { ApiError } from '../api/errors';
import { supabaseUrl as url } from '../endpoints';
import { secureSessionStorage } from './storage';
import { onboardingSchema, type OnboardingProgress } from '../../web/lib/contracts/onboarding';
import { demoEnabled, demoOnboarding, saveDemoOnboarding } from '../demoFlow';

const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const authConfigured = Boolean(url && key);
let client: SupabaseClient | undefined;

/**
 * One session per device. Supabase names its storage after the server's host, and a development build rewrites that
 * host to whichever address reached Metro, so each address kept a session of its own. Logging out cleared only the one
 * in use, and opening the app through another address signed back in to whatever account was left there. The key is
 * named after the configured server instead, as Supabase would name it, so a release build keeps the key it had.
 */
function sessionKey() {
  return `sb-${new URL(process.env.EXPO_PUBLIC_SUPABASE_URL!).hostname.split('.')[0]}-auth-token`;
}

function auth() {
  if (!url || !key) throw new ApiError(503, 'setup_required', 'Stan CONNECT authentication is not configured.');
  if (!client) {
    const native = Platform.OS !== 'web';
    const supabase = createClient(url, key, { auth: {
      ...(native ? { storage: secureSessionStorage, storageKey: sessionKey(), lock: processLock } : {}),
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
  if (error.code === 'anonymous_provider_disabled') return new ApiError(503, 'setup_required', message);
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

export async function sendOtp(email: string): Promise<void> {
  const { error } = await auth().signInWithOtp({ email: normalizedEmail(email), options: { shouldCreateUser: false } });
  if (error) throw authFailure(error, 'The code could not be sent. Check the address and try again.');
}

export async function verifyOtp(email: string, token: string, type: 'email' | 'email_change' = 'email'): Promise<void> {
  if (!/^\d{6}$/.test(token.trim())) throw new ApiError(422, 'invalid_input', 'Enter the six-digit code from your email.');
  const owner = type === 'email_change' ? (await getSession())?.user.id : undefined;
  if (type === 'email_change' && !owner) throw new ApiError(401, 'unauthenticated', 'Your session has expired.');
  const { data, error } = await auth().verifyOtp({ email: normalizedEmail(email), token: token.trim(), type });
  if (error) throw authFailure(error, 'The code is invalid or has expired. Request another code and try again.');
  if (!data.session || !data.user?.email_confirmed_at || data.user.is_anonymous || (owner && data.user.id !== owner)) {
    throw new ApiError(401, 'unauthenticated', 'The email address still needs to be verified.');
  }
}

export async function sendAccountEmailOtp(email: string): Promise<void> {
  if (!(await getSession())?.user.is_anonymous) {
    throw new ApiError(401, 'unauthenticated', 'An Instagram-connected session is required to add an email.');
  }
  const { error } = await auth().updateUser({ email: normalizedEmail(email) });
  if (error) throw authFailure(error, 'The code could not be sent. Check the address and try again.');
}

/** Saves which Beeper channel Stanley uses for this member. The API reads it from the auth user. */
export async function setStanleyChannel(channel: 'telegram' | 'whatsapp'): Promise<void> {
  if (demoEnabled) return;
  const { error } = await auth().updateUser({ data: { stanleyChannel: channel } });
  if (error) throw authFailure(error, 'Stanley’s channel could not be saved. Try again.');
}

let onboardingWrites = Promise.resolve();

export async function readOnboarding(userId: string) {
  if (demoEnabled) return demoOnboarding(userId);
  await onboardingWrites;
  const { data, error } = await auth().getUser();
  if (error) throw authFailure(error, 'Onboarding progress couldn’t be loaded. Try again.');
  if (data.user?.id !== userId) throw new ApiError(401, 'unauthenticated', 'Sign in again to resume onboarding.');
  return onboardingSchema.safeParse(data.user.user_metadata.onboarding).data;
}

export function saveOnboarding(userId: string, onboarding: OnboardingProgress, stanleyChannel?: 'telegram' | 'whatsapp') {
  if (demoEnabled) return Promise.resolve(saveDemoOnboarding(userId, onboarding));
  const write = onboardingWrites.then(async () => {
    if ((await getSession())?.user.id !== userId) throw new ApiError(401, 'unauthenticated', 'Sign in again to save onboarding.');
    const { error } = await auth().updateUser({ data: { onboarding, ...(stanleyChannel && { stanleyChannel }) } });
    if (error) throw authFailure(error, 'Onboarding progress couldn’t be saved. Try again.');
  });
  onboardingWrites = write.catch(() => {});
  return write;
}

export async function startDeviceSession(): Promise<string> {
  const current = await getSession();
  if (current) return current.access_token;
  const { data, error } = await auth().signInAnonymously();
  if (error) throw authFailure(error, 'Instagram sign-in is temporarily unavailable. Try again.');
  if (!data.session || !data.user?.is_anonymous) {
    throw new ApiError(503, 'unavailable', 'The session could not be started.');
  }
  return data.session.access_token;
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
