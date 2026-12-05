import { ApiError } from '../api/errors';

export const instagramReturnPath = '/instagram/return';
export const nativeInstagramReturn = 'stanconnect://instagram/return';
const lifetime = 11 * 60_000;
const secretPattern = /^[0-9a-f]{64}$/;
const handlePattern = /^[A-Za-z0-9_.]{1,30}$/;

type InstagramCallback = { ticket: string } | { error: 'cancelled' | 'failed' | 'account_selection' } | { empty: true };
type Credential = { ticket: string; verifier: string };
type Pending = {
  verifier: string;
  target: string | null;
  expiresAt: number;
  ticket?: string;
  handle?: string;
};

export type InstagramStatus =
  | { phase: 'idle' | 'starting' }
  | { phase: 'returning'; target: string | null }
  | { phase: 'email' | 'complete'; target: string | null; handle: string }
  | { phase: 'error'; target: string | null; returned: boolean; retry: boolean; message: string };

type Dependencies = {
  platform: 'web' | 'native';
  read: () => Promise<string | null>;
  write: (value: string | null) => Promise<void>;
  verifier: () => Promise<string>;
  sha256: (value: string) => Promise<string>;
  session: () => Promise<string | null>;
  start: (body: { platform: 'web' | 'native'; challenge: string }) => Promise<{ authorizeUrl: string }>;
  resolve: (body: Credential) => Promise<{ handle: string; tokenHash: string | null }>;
  link: (body: Credential, session: string) => Promise<{ handle: string }>;
  verifyMagicLink: (tokenHash: string) => Promise<void>;
  update: (status: InstagramStatus) => void;
};

const cancelled = 'Instagram connection was canceled. You can try again.';
const interrupted = 'Instagram connection was interrupted. You can try again.';
const failed = 'Instagram could not be connected. Try again.';
const selectAccount = 'Choose exactly one Instagram Creator or Business account in Meta, then try again.';
const expired = 'This Instagram connection has expired. Start again to continue.';

function safeTarget(value: unknown): string | null {
  return typeof value === 'string' && /^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+$/i.test(value)
    && value !== instagramReturnPath && value !== '/sign-in' ? value : null;
}

function instagramAuthorizeUrl(value: string) {
  const url = new URL(value);
  const endpoint = url.origin + url.pathname;
  const instagram = endpoint === 'https://www.instagram.com/oauth/authorize';
  const unified = endpoint === 'https://www.facebook.com/dialog/oauth' &&
    /^\d{1,32}$/.test(url.searchParams.get('config_id') ?? '') &&
    url.searchParams.get('response_type') === 'code';
  if ((!instagram && !unified) || url.username || url.password || url.href.includes('#')) {
    throw new Error('Invalid Instagram authorization URL.');
  }
  return url.href;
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
    return { error: oneFragmentField && (error === 'cancelled' || error === 'account_selection') ? error : 'failed' };
  } catch {
    return null;
  }
}

function displayError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 409) return 'This Instagram account could not be linked to the signed-in account. Check the accounts and try again.';
    if (error.status === 429) return 'Too many connection attempts. Wait a moment and try again.';
    if (error.code === 'setup_required') return 'Instagram sign-in is unavailable until Stan Connect is configured.';
    if (error.status === 404 || error.status === 410 || error.status === 422) return expired;
    if (error.status === 401) return 'Verify your email to continue connecting Instagram.';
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
      ticket: typeof parsed.ticket === 'string' && secretPattern.test(parsed.ticket) ? parsed.ticket : undefined,
      handle: typeof parsed.handle === 'string' && handlePattern.test(parsed.handle) ? parsed.handle : undefined,
    };
  }

  function errorStatus(error: unknown, target: string | null, returned: boolean, retry: boolean) {
    deps.update({ phase: 'error', message: displayError(error), target, returned, retry });
  }

  async function complete(current: Pending & { ticket: string }) {
    const { verifier, ticket, target } = current;
    deps.update({ phase: 'returning', target });
    try {
      const credential = { verifier, ticket };
      const session = await deps.session();
      let handle: string;
      if (session) {
        ({ handle } = await deps.link(credential, session));
      } else {
        if (current.handle) {
          deps.update({ phase: 'email', target, handle: current.handle });
          return;
        }
        const result = await deps.resolve(credential);
        handle = result.handle;
        if (!handlePattern.test(handle)) throw new Error('Invalid Instagram response.');
        if (result.tokenHash === null) {
          await deps.write(JSON.stringify({ ...current, handle }));
          deps.update({ phase: 'email', target, handle });
          return;
        }
        const laterSession = await deps.session();
        if (laterSession) ({ handle } = await deps.link(credential, laterSession));
        else await deps.verifyMagicLink(result.tokenHash);
      }
      if (!handlePattern.test(handle)) throw new Error('Invalid Instagram response.');
      await deps.write(null);
      deps.update({ phase: 'complete', target, handle });
    } catch (error) {
      const retry = !(error instanceof ApiError) || error.status >= 500 || error.status === 429;
      if (!retry) await deps.write(null);
      errorStatus(error, target, true, retry);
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
      deps.update({ phase: 'error', target: current?.target ?? null, returned: true, message: expired, retry: false });
    }
    else if (current && cancelUnreturned) {
      await deps.write(null);
      deps.update({ phase: 'error', target: current.target, returned: false, message: cancelled, retry: false });
    }
  }

  return {
    begin: (destination: string | null) => serialize(async () => {
      const target = safeTarget(destination);
      let verifier: string | undefined;
      try {
        deps.update({ phase: 'starting' });
        lastDenial = undefined;
        verifier = await deps.verifier();
        const challenge = await deps.sha256(verifier);
        await deps.write(JSON.stringify({ verifier, target, expiresAt: Date.now() + lifetime }));
        const { authorizeUrl } = await deps.start({ platform: deps.platform, challenge });
        return { authorizeUrl: instagramAuthorizeUrl(authorizeUrl), verifier };
      } catch (error) {
        if (verifier) await deps.write(null).catch(() => {});
        errorStatus(error, target, false, false);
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
          deps.update({ phase: 'error', target: current?.target ?? null, returned: true,
            message: callback.error === 'account_selection' ? selectAccount : callback.error === 'cancelled' ? cancelled : failed,
            retry: false });
          return;
        }
        const fingerprint = await deps.sha256(callback.ticket);
        if (fingerprint === lastTicket) return;
        current = await pending();
        if (current?.ticket && current.ticket !== callback.ticket) return;
        if (!current) {
          lastTicket = fingerprint;
          deps.update({ phase: 'error', target: null, returned: true, message: expired, retry: false });
          return;
        }
        const claimed = { ...current, ticket: callback.ticket, expiresAt: current.ticket ? current.expiresAt : Date.now() + lifetime };
        await deps.write(JSON.stringify(claimed));
        saved = true;
        lastTicket = fingerprint;
        scrub();
        await complete(claimed);
      } catch (error) {
        errorStatus(error, current?.target ?? null, true, saved);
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
        deps.update({ phase: 'error', target: current.target, returned: false, message, retry: false });
      } catch (cause) {
        errorStatus(cause, null, false, false);
      }
    }),

    abandon: () => serialize(async () => {
      await deps.write(null);
      deps.update({ phase: 'idle' });
    }),
  };
}
