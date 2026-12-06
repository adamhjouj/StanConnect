import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { randomUUID } from 'expo-crypto';
import type { FormValues } from '../ui/primitives.types';
import type { InstagramPurpose, InstagramStatus } from '../auth/instagramFlow';

export type Reply = { data: unknown } | { error: { code: string; message: string; status?: number } };
export type Gateway = (path: string, method: string, body?: unknown, requestId?: string) => Promise<Reply>;
/** send emails a sign-in link. The account-email actions add a recovery email with a code. */
export type AuthGateway = (action: 'send' | 'send-account-email' | 'verify-account-email' | 'sign-out', email?: string, code?: string) => Promise<Reply>;
/**
 * A sign-in that finishes at the auth callback: Facebook's, which Welcome and invitations label Continue with Instagram,
 * from the moment it opens, or an emailed link's, once it is opened. complete means a session exists and the app still
 * has to move on to the account.
 */
export type CallbackStatus = { phase: 'idle' } | { phase: 'starting' | 'complete'; via: 'facebook' | 'email' } | { phase: 'error'; message: string };

export class RequestError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function unwrap<T>(reply: Promise<Reply>): Promise<T> {
  const result = await reply;
  if ('error' in result) throw new RequestError(result.error.code, result.error.message, result.error.status);
  return result.data as T;
}

type Runtime = {
  request: <T>(path: string, method?: string, body?: unknown, requestId?: string) => Promise<T>;
  auth: AuthGateway;
  openExternal?: (url: string) => Promise<void>;
  navigate: (path: string, replace?: boolean) => void;
  accountPath: (destination: string) => string;
  refresh: () => void;
  revision: number;
  signInFor: (path: string) => void;
  callback: CallbackStatus;
  /** Signs in with Facebook, then goes on to path, or the account. */
  startFacebookFor: (path?: string | null) => void;
  instagram: InstagramStatus;
  /** Opens Instagram's login, or Meta's business login for connect, and comes back to path. */
  startInstagramFor: (path?: string | null, purpose?: InstagramPurpose) => void;
  startDemo?: () => void;
  resumeInstagram: () => Promise<void>;
  returnPath: () => string | null;
  rememberReturnPath: (path: string) => void;
  rememberInvite: (path: string | null) => void;
  invitation: () => string | null;
  clearReturnPath: () => void;
};

const RuntimeContext = createContext<Runtime | null>(null);

export function RuntimeProvider({ value, children }: { value: Runtime; children: ReactNode }) {
  return <RuntimeContext value={value}>{children}</RuntimeContext>;
}

export function useRuntime() {
  const runtime = useContext(RuntimeContext);
  if (!runtime) throw new Error('The application session is unavailable.');
  return runtime;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function useRead<T>(path: string | null) {
  const { request, revision } = useRuntime();
  const [state, setState] = useState<{ path: string | null; revision: number; data?: T; error?: unknown }>({ path, revision: -1 });
  const [retryCount, setRetryCount] = useState(0);
  const refresh = useCallback(() => setRetryCount(count => count + 1), []);
  useEffect(() => {
    if (!path) return;
    let active = true;
    request<T>(path).then(
      data => { if (active) setState({ path, revision, data }); },
      error => { if (active) setState({ path, revision, error }); },
    );
    return () => { active = false; };
  }, [path, request, revision, retryCount]);
  // A paused read (a null path) keeps what it last showed, so a screen under a pushed one doesn't blank mid-transition.
  const shown = path === null || state.path === path;
  return {
    current: state.path === path && state.revision === revision,
    data: shown ? state.data : undefined,
    error: shown ? state.error : undefined,
    refresh,
  };
}

const refreshErrors = new Set(['stale_version', 'state_conflict', 'cap_exhausted', 'idempotency_conflict']);

export const requestUuid = randomUUID;

export function useAction() {
  const { request, refresh } = useRuntime();
  const pending = useRef(false);
  const last = useRef<{ signature: string; id: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  async function run<T>(task: () => Promise<T>, message?: string): Promise<T | undefined> {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const data = await task();
      if (message) setSuccess(message);
      return data;
    } catch (cause) {
      const conflict = cause instanceof RequestError && refreshErrors.has(cause.code);
      setError(errorMessage(cause) + (conflict ? ' The latest state is being loaded.' : ''));
      if (conflict) refresh();
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function mutate<T>(path: string, method: string, body: unknown, message?: string) {
    return run(async () => {
      const signature = JSON.stringify([path, method, body]);
      if (last.current?.signature !== signature) last.current = { signature, id: requestUuid() };
      const result = await request<T>(path, method, body, last.current.id);
      last.current = null;
      refresh();
      return result;
    }, message);
  }
  return { busy, error, success, run, mutate };
}

export const TORONTO = 'America/Toronto';

export function useClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function dateTime(value: string | null | undefined, zone = TORONTO) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Time unavailable';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, weekday: 'short', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  }).format(new Date(value));
}

export function dateOnly(value: string | null | undefined, zone = TORONTO) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, month: 'long', day: 'numeric', year: 'numeric',
  }).format(new Date(value));
}

function dateParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

export function localDateInput(value: string, zone = TORONTO) {
  return dateParts(new Date(value), zone);
}

export function dateInputToInstant(value: string, zone = TORONTO) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error('Choose a date and time.');
  const base = Date.parse(value + ':00Z');
  if (!Number.isFinite(base)) throw new Error('Choose a valid date and time.');
  const candidates = new Set<number>();
  for (const probe of [base - 86400000, base, base + 86400000]) {
    const offset = Date.parse(dateParts(new Date(probe), zone) + ':00Z') - probe;
    const candidate = base - offset;
    if (dateParts(new Date(candidate), zone) === value) candidates.add(candidate);
  }
  if (candidates.size !== 1) throw new Error('This time is skipped or repeated when clocks change. Choose another time.');
  return new Date([...candidates][0]).toISOString();
}

export function titleCase(value: string) {
  const phrase = value.replaceAll('_', ' ').replaceAll('-', ' ');
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

export function safePath(value: string | null | undefined): string | null {
  return value && /^\/(?:[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\/?)?$/.test(value)
    ? value.replace(/\/$/, '') || '/' : null;
}

export function deepLinkPath(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'stanconnect:') return safePath(`/${url.hostname}${url.pathname}`);
    if (url.protocol === 'https:' || url.protocol === 'http:') return safePath(url.pathname);
  } catch { return null; }
  return null;
}

export const isInvitePath = (path: string) => /^\/invite\/[0-9a-f]{64}$/.test(path);


export function inputList(value: FormDataEntryValue | null, separator = ',') {
  return typeof value === 'string' ? [...new Set(value.split(separator).map(item => item.trim()).filter(Boolean))] : [];
}

export const stringValue = (form: FormValues, key: string) => String(form.get(key) ?? '').trim();
