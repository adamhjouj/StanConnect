import { ApiError } from '../api/errors';

export const instagramReturnPath = '/instagram/return';
export const nativeInstagramReturn = 'stanconnect://instagram/return';
const lifetime = 11 * 60_000;
const secretPattern = /^[0-9a-f]{64}$/;
const handlePattern = /^[A-Za-z0-9_.]{1,30}$/;

type InstagramCallbackError = 'cancelled' | 'failed' | 'account_selection' | 'data_use_checkup';
type InstagramCallback = { ticket: string } | { error: InstagramCallbackError } | { empty: true };
type Credential = { ticket: string; verifier: string };
/** login signs in from Welcome. connect links a professional account through Meta's business login, in onboarding. */
export type InstagramPurpose = 'login' | 'connect';
/** Which login the server opened: Instagram's own, or Meta's business login, which signing in falls back to. */
export type InstagramVia = 'instagram' | 'meta';
type Pending = {
  verifier: string;
  target: string | null;
  purpose: InstagramPurpose;
  via?: InstagramVia;
  expiresAt: number;
  ticket?: string;
};

export type InstagramStatus =
  | { phase: 'idle' }
  | { phase: 'starting'; purpose: InstagramPurpose }
  | { phase: 'returning'; target: string | null; purpose: InstagramPurpose }
  | { phase: 'complete'; target: string | null; handle: string; purpose: InstagramPurpose; via?: InstagramVia }
  | { phase: 'error'; target: string | null; returned: boolean; retry: boolean; message: string; purpose: InstagramPurpose };

type Dependencies = {
  platform: 'web' | 'native';
  read: () => Promise<string | null>;
  write: (value: string | null) => Promise<void>;
  verifier: () => Promise<string>;
  sha256: (value: string) => Promise<string>;
  session: () => Promise<string | null>;
  startDeviceSession: () => Promise<string>;
  start: (body: { platform: 'web' | 'native'; challenge: string; purpose: InstagramPurpose }) => Promise<{ authorizeUrl: string }>;
  resolve: (body: Credential) => Promise<{ handle: string; tokenHash: string | null }>;
  link: (body: Credential, session: string) => Promise<{ handle: string }>;
  verifyMagicLink: (tokenHash: string) => Promise<void>;
  update: (status: InstagramStatus) => void;
};

const cancelled = 'Instagram connection was canceled. You can try again.';
const interrupted = 'Instagram connection was interrupted. You can try again.';
const failed = 'Instagram could not be connected. Try again.';
const expired = 'This Instagram connection has expired. Start again to continue.';
const callbackMessages: Record<InstagramCallbackError, string> = {
  cancelled,
  failed,
  account_selection: 'Choose exactly one Instagram Creator or Business account in Meta, then try again.',
  data_use_checkup: 'Instagram is temporarily unavailable while Stan CONNECT renews access with Meta.',
};

function safeTarget(value: unknown): string | null {
  return typeof value === 'string' && /^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+$/i.test(value)
    && value !== instagramReturnPath && value !== '/sign-in' ? value : null;
}

// Connecting always goes through Meta. Signing in uses Instagram's own login when the server has it.
function instagramAuthorizeUrl(value: string, purpose: InstagramPurpose): { url: string; via: InstagramVia } {
  const url = new URL(value);
  const endpoint = url.origin + url.pathname;
  const instagram = purpose === 'login' && endpoint === 'https://www.instagram.com/oauth/authorize';
  const unified = endpoint === 'https://www.facebook.com/dialog/oauth' &&
    /^\d{1,32}$/.test(url.searchParams.get('config_id') ?? '') &&
    url.searchParams.get('response_type') === 'code';
  if ((!instagram && !unified) || url.username || url.password || url.href.includes('#')) {
    throw new Error('Invalid Instagram authorization URL.');
  }
  return { url: url.href, via: instagram ? 'instagram' : 'meta' };
}

export function instagramCallback(value: string, webOrigin?: string): InstagramCallback | null {
  try {
    const url = new URL(value);
    const matches = webOrigin ? url.origin === webOrigin && url.pathname === instagramReturnPath
      : url.protocol === 'stanconnect:' && url.hostname === 'instagram' && url.pathname === '/return';
    if (!matches || url.username || url.password || (!webOrigin && url.port)) return null;
    if (!url.hash && !url.search) return { empty: true };
    const params = new URLSearchParams(url.hash.slice(1));
    const tickets = params.getAll('ticket');
    const errors = params.getAll('error');
    const oneFragmentField = !url.search && Array.from(params).length === 1;
    if (oneFragmentField && tickets.length === 1 && secretPattern.test(tickets[0])) return { ticket: tickets[0] };
    const error = errors[0];
    return { error: oneFragmentField && (error === 'cancelled' || error === 'account_selection' || error === 'data_use_checkup') ? error : 'failed' };
  } catch {
    return null;
  }
}

function displayError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'instagram_https_required') return 'Open Stan CONNECT over HTTPS to connect Instagram.';
    if (error.status === 409) return 'This Instagram account could not be linked. If you connected it before, open Stan CONNECT on the same device or sign in with your recovery email.';
    if (error.status === 429) return 'Too many connection attempts. Wait a moment and try again.';
    if (error.code === 'setup_required') return 'Instagram sign-in is unavailable until Stan CONNECT is configured.';
    if (error.code === 'unreachable') return 'Stan CONNECT could not be reached. Check your connection and try again.';
    if (error.status === 404 || error.status === 410 || error.status === 422) return expired;
    if (error.status >= 500) return 'Instagram sign-in is temporarily unavailable. Try again.';
  }
  return failed;
}

export function createInstagramFlow(deps: Dependencies) {
  let queue: Promise<unknown> = Promise.resolve();
  let lastTicket: string | undefined;
  let lastDenial: string | undefined;

  function serialize<T>(operation: () => Promise<T>) {
    const next = queue.then(operation);
    queue = next.catch(() => {});
    return next;
  }

  async function pending(): Promise<Pending | null> {
    const value = await deps.read();
    if (!value) return null;
    let parsed: Partial<Pending> | null = null;
    try { parsed = JSON.parse(value); } catch { /* Discard invalid storage. */ }
    if (!parsed || typeof parsed.verifier !== 'string' || !secretPattern.test(parsed.verifier)
      || typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= Date.now()) {
      await deps.write(null);
      return null;
    }
    return {
      verifier: parsed.verifier, target: safeTarget(parsed.target), expiresAt: parsed.expiresAt,
      purpose: parsed.purpose === 'connect' ? 'connect' : 'login',
      via: parsed.via === 'instagram' || parsed.via === 'meta' ? parsed.via : undefined,
      ticket: typeof parsed.ticket === 'string' && secretPattern.test(parsed.ticket) ? parsed.ticket : undefined,
    };
  }

  function errorStatus(error: unknown, target: string | null, returned: boolean, retry: boolean, purpose: InstagramPurpose = 'login') {
    deps.update({ phase: 'error', message: displayError(error), target, returned, retry, purpose });
  }

  async function complete(current: Pending & { ticket: string }) {
    const { verifier, ticket, target, purpose, via } = current;
    deps.update({ phase: 'returning', target, purpose });
    try {
      const credential = { verifier, ticket };
      const session = await deps.session();
      let handle: string;
      if (session) {
        ({ handle } = await deps.link(credential, session));
      } else {
        const result = await deps.resolve(credential);
        handle = result.handle;
        if (!handlePattern.test(handle)) throw new Error('Invalid Instagram response.');
        const laterSession = await deps.session();
        if (laterSession) ({ handle } = await deps.link(credential, laterSession));
        else if (result.tokenHash) await deps.verifyMagicLink(result.tokenHash);
        else ({ handle } = await deps.link(credential, await deps.startDeviceSession()));
      }
      if (!handlePattern.test(handle)) throw new Error('Invalid Instagram response.');
      await deps.write(null);
      deps.update({ phase: 'complete', target, handle, purpose, via });
    } catch (error) {
      const retry = !(error instanceof ApiError) || error.status >= 500 || error.status === 429;
      if (!retry) await deps.write(null);
      errorStatus(error, target, true, retry, purpose);
    }
  }

  async function restore(showExpired: boolean, cancelUnreturned = false) {
    const current = await pending();
    if (current?.ticket) {
      lastTicket = await deps.sha256(current.ticket);
      await complete({ ...current, ticket: current.ticket });
    }
    else if (showExpired) {
      if (current) await deps.write(null);
      deps.update({ phase: 'error', target: current?.target ?? null, returned: true, message: expired, retry: false,
        purpose: current?.purpose ?? 'login' });
    }
    else if (current && cancelUnreturned) {
      await deps.write(null);
      deps.update({ phase: 'error', target: current.target, returned: false, message: cancelled, retry: false, purpose: current.purpose });
    }
  }

  return {
    begin: (destination: string | null, purpose: InstagramPurpose = 'login') => serialize(async () => {
      const target = safeTarget(destination);
      let verifier: string | undefined;
      try {
        deps.update({ phase: 'starting', purpose });
        lastDenial = undefined;
        verifier = await deps.verifier();
        const challenge = await deps.sha256(verifier);
        const expiresAt = Date.now() + lifetime;
        await deps.write(JSON.stringify({ verifier, target, purpose, expiresAt }));
        const opened = instagramAuthorizeUrl((await deps.start({ platform: deps.platform, challenge, purpose })).authorizeUrl, purpose);
        await deps.write(JSON.stringify({ verifier, target, purpose, via: opened.via, expiresAt }));
        return { authorizeUrl: opened.url, verifier };
      } catch (error) {
        if (verifier) await deps.write(null).catch(() => {});
        errorStatus(error, target, false, false, purpose);
      }
    }),

    receive: (callback: InstagramCallback, clearUrl: () => void = () => {}) => serialize(async () => {
      let current: Pending | null = null;
      let saved = false;
      let urlCleared = false;
      const scrub = () => {
        if (urlCleared) return;
        urlCleared = true;
        clearUrl();
      };
      try {
        if ('empty' in callback) {
          scrub();
          await restore(true);
          return;
        }
        if ('error' in callback) {
          if (lastDenial === callback.error) return;
          current = await pending();
          if (current?.ticket) return;
          lastDenial = callback.error;
          await deps.write(null);
          const purpose = current?.purpose ?? 'login';
          const message = callback.error === 'data_use_checkup' && purpose === 'login'
            ? 'Instagram sign-in is temporarily unavailable. Sign in with email.' : callbackMessages[callback.error];
          deps.update({ phase: 'error', target: current?.target ?? null, returned: true,
            message, retry: false, purpose });
          return;
        }
        const fingerprint = await deps.sha256(callback.ticket);
        if (fingerprint === lastTicket) return;
        current = await pending();
        if (current?.ticket && current.ticket !== callback.ticket) return;
        if (!current) {
          lastTicket = fingerprint;
          deps.update({ phase: 'error', target: null, returned: true, message: expired, retry: false, purpose: 'login' });
          return;
        }
        const claimed = { ...current, ticket: callback.ticket, expiresAt: current.ticket ? current.expiresAt : Date.now() + lifetime };
        await deps.write(JSON.stringify(claimed));
        saved = true;
        lastTicket = fingerprint;
        scrub();
        await complete(claimed);
      } catch (error) {
        errorStatus(error, current?.target ?? null, true, saved, current?.purpose);
      } finally {
        scrub();
      }
    }),

    resume: (showExpired = false, cancelUnreturned = false) => serialize(async () => {
      try { await restore(showExpired, cancelUnreturned); }
      catch (error) { errorStatus(error, null, showExpired, showExpired); }
    }),

    closed: (verifier: string, outcome: 'cancelled' | 'interrupted' | 'failed' = 'cancelled') => serialize(async () => {
      try {
        const current = await pending();
        if (!current || current.verifier !== verifier || current.ticket) return;
        if (outcome !== 'interrupted') await deps.write(null);
        const message = outcome === 'failed' ? failed : outcome === 'interrupted' ? interrupted : cancelled;
        deps.update({ phase: 'error', target: current.target, returned: false, message, retry: false, purpose: current.purpose });
      } catch (cause) {
        errorStatus(cause, null, false, false);
      }
    }),
  };
}
