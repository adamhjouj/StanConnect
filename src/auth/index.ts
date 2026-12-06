import 'react-native-url-polyfill/auto';
import { createClient, processLock, type AuthError, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { ApiError } from '../api/errors';
import { supabaseUrl as url } from '../endpoints';
import { secureSessionStorage } from './storage';
import { readAuthReturn } from './callback';
import { onboardingSchema, type OnboardingProgress } from '../../web/lib/contracts/onboarding';
import { demoEnabled, demoOnboarding, saveDemoOnboarding } from '../demoFlow';

export { isSignInLink } from './callback';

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
      // Facebook sign-in comes back with a code, which only this device can exchange.
      flowType: 'pkce',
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

/** Supabase with the signed-in member's session, for the reads that don't go through the API, such as notifications. */
export function memberDatabase() {
  auth();
  return client!;
}

function authFailure(error: AuthError, message: string) {
  if (error.code === 'anonymous_provider_disabled') return new ApiError(503, 'setup_required', message);
  if (error.status === 429) return new ApiError(429, 'rate_limited', 'Wait a minute before asking for another email.');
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

let linkSender: SupabaseClient | undefined;

/**
 * Emails a Supabase magic link that comes back to redirectTo, for finishAuthCallback. An address with no account gets
 * one, as Continue with Instagram makes one for a new Facebook login.
 *
 * The link is asked for without PKCE, by a client that keeps nothing. With PKCE, Supabase's own email (the one hosted
 * Supabase sends) came back with a code that only the verifier saved on this phone could redeem, and on 2026-12-06 the
 * TestFlight app opened such a link and never signed in. Now that email comes back with the session itself, and our
 * template comes back with a token hash. Neither needs anything this phone kept.
 */
export async function sendSignInLink(email: string, redirectTo: string): Promise<void> {
  auth();
  linkSender ??= createClient(url!, key!, { auth: {
    flowType: 'implicit', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'sb-sign-in-link',
  } });
  const { error } = await linkSender.auth.signInWithOtp({ email: normalizedEmail(email), options: { emailRedirectTo: redirectTo } });
  if (error) throw authFailure(error, 'The link could not be sent. Check the address and try again.');
}

/** Confirms the recovery email that sendAccountEmailOtp sent a code to, for the account signed in now. */
export async function verifyAccountEmail(email: string, token: string): Promise<void> {
  if (!/^\d{6}$/.test(token.trim())) throw new ApiError(422, 'invalid_input', 'Enter the six-digit code from your email.');
  const owner = (await getSession())?.user.id;
  if (!owner) throw new ApiError(401, 'unauthenticated', 'Your session has expired.');
  const { data, error } = await auth().verifyOtp({ email: normalizedEmail(email), token: token.trim(), type: 'email_change' });
  if (error) throw authFailure(error, 'The code is invalid or has expired. Request another code and try again.');
  if (!data.session || !data.user?.email_confirmed_at || data.user.is_anonymous || data.user.id !== owner) {
    throw new ApiError(401, 'unauthenticated', 'The email address still needs to be verified.');
  }
}

/** Adds a recovery email to an account that has none: an Instagram device account, or a Facebook one that shared none. */
export async function sendAccountEmailOtp(email: string): Promise<void> {
  const user = (await getSession())?.user;
  if (!user) throw new ApiError(401, 'unauthenticated', 'Your session has expired.');
  if (!user.is_anonymous && user.email) throw new ApiError(409, 'state_conflict', 'This account already has an email.');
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

/** Where Facebook sign-in and emailed sign-in links return to the native app. Supabase's redirect allow list names it too. */
export const authCallback = 'stanconnect://auth/callback';
/** Where they return on the web, as a page of its own, so leaving it drops the code or token from the address. */
export const authCallbackPath = '/auth/callback';
const facebookUnavailable = 'Facebook sign-in is temporarily unavailable. Try again.';

async function facebookEnabled() {
  let settings: unknown;
  try {
    const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key! }, signal: AbortSignal.timeout(8_000) });
    settings = await response.json();
  } catch {
    throw new ApiError(503, 'unreachable', 'Stan CONNECT could not be reached. Check your connection and try again.');
  }
  const external = typeof settings === 'object' && settings && 'external' in settings ? settings.external : null;
  return typeof external === 'object' && external !== null && 'facebook' in external && external.facebook === true;
}

/** Facebook's login through Supabase, which returns to redirectTo with a code. */
export async function facebookAuthorizeUrl(redirectTo: string): Promise<string> {
  const client = auth();
  if (!(await facebookEnabled())) {
    throw new ApiError(503, 'setup_required', 'Facebook sign-in isn’t set up yet. Sign in with email.');
  }
  const { data, error } = await client.signInWithOAuth({ provider: 'facebook',
    // Supabase asks for the email itself.
    options: { redirectTo, skipBrowserRedirect: true } });
  if (error) throw authFailure(error, facebookUnavailable);
  if (!data.url) throw new ApiError(503, 'unavailable', facebookUnavailable);
  return data.url;
}

/** Whether this account signed in with Facebook, and so can always sign back in, even without an email. */
export async function signsInWithFacebook(): Promise<boolean> {
  if (demoEnabled || !authConfigured) return false;
  const session = await getSession().catch(() => null);
  return session?.user.identities?.some(identity => identity.provider === 'facebook') === true;
}

const linkUsed = 'This sign-in link has expired or was already used. Ask for another one.';

/**
 * Signs in with what came back to the auth callback (see readAuthReturn): an emailed link's token hash or session, or
 * the code Facebook's login left. False means the person turned Facebook down.
 */
export async function finishAuthCallback(returnUrl: string): Promise<boolean> {
  const returned = readAuthReturn(returnUrl);
  if (returned.kind === 'token') {
    // Our email template puts it there. Unlike Facebook's code, it needs nothing this device kept, so it works on
    // whichever device opens the email. Type email takes the first link, which confirms a new account, and later ones.
    const { data, error } = await auth().verifyOtp({ token_hash: returned.tokenHash, type: 'email' });
    if (error) {
      throw authFailure(error, error.status !== undefined && error.status < 500
        ? linkUsed : 'Stan CONNECT could not be reached. Check your connection and open the link again.');
    }
    if (!data.session) throw new ApiError(401, 'unauthenticated', 'The session could not be started.');
    return true;
  }
  if (returned.kind === 'session') {
    // Supabase's own email template, after its `/verify` page already checked the link.
    const { data, error } = await auth().setSession({ access_token: returned.accessToken, refresh_token: returned.refreshToken });
    if (error) {
      throw authFailure(error, error.status !== undefined && error.status < 500
        ? linkUsed : 'Stan CONNECT could not be reached. Check your connection and open the link again.');
    }
    if (!data.session) throw new ApiError(401, 'unauthenticated', 'The session could not be started.');
    return true;
  }
  if (returned.kind === 'link-failed') throw new ApiError(401, 'link_expired', linkUsed);
  if (returned.kind === 'declined') return false;
  if (returned.kind === 'failed') {
    // Supabase can't create an account without an address, and Facebook accounts made with a phone number have none.
    if (/email/i.test(returned.reason)) {
      throw new ApiError(422, 'facebook_email_missing', 'Your Facebook account has no email address. Sign in with email instead.');
    }
    throw new ApiError(502, 'facebook_failed', 'Facebook sign-in could not be completed. Try again.');
  }
  const { data, error } = await auth().exchangeCodeForSession(returned.code);
  if (error) throw authFailure(error, 'Facebook sign-in could not be completed. Try again.');
  if (!data.session) throw new ApiError(401, 'unauthenticated', 'The session could not be started.');
  return true;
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
