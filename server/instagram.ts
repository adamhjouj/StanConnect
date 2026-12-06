import { createHash, randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { ApiError } from '../src/api/errors';
import { gatewayFailure } from '../web/lib/contracts/gateway';

const callbackPath = '/api/instagram/callback';
const hex = z.string().regex(/^[0-9a-f]{64}$/);
const platform = z.enum(['web', 'native']);
// login: signing in from Welcome. connect: linking a professional account through Meta in onboarding.
const purpose = z.enum(['login', 'connect']);
const startInput = z.strictObject({ platform, challenge: hex, purpose: purpose.default('login') });
// The full state is stored as a digest, binding the login type and any alternate browser origin.
// instagram: Instagram's own login, which proves the person and signs a returning member in.
// meta: Meta's business login (Unified login), which proves access to an account a business portfolio manages.
const statePattern = /^(instagram|meta)\.[0-9a-f]{64}(?:\.([0-9a-f]{64}))?$/;
const ticketInput = z.strictObject({ ticket: hex, verifier: hex });
const handleSchema = z.string().regex(/^[A-Za-z0-9._]{1,30}$/);
const scope = 'instagram_business_basic';
const nativeReturn = 'stanconnect://instagram/return';

type Platform = z.infer<typeof platform>;
type OAuthApp = { appId: string; appSecret: string };
/**
 * instagram is an app with API setup with Instagram login. Meta no longer offers it to new apps.
 * meta is a Meta app and its Facebook Login for Business configuration. Signing in uses it when instagram is unset.
 */
type Config = { redirectUri: string; webReturn: string; alternateReturns: Map<string, string>; graphVersion: string;
  instagram?: OAuthApp; meta?: OAuthApp & { configId: string } };
type MetaFetch = (url: URL, init: RequestInit) => Promise<Response>;
type Json = Record<string, unknown>;

const hash = (value: string) => createHash('sha256').update(value, 'ascii').digest('hex');
const secret = () => randomBytes(32).toString('hex');

export function instagramCdnUrl(value: unknown) {
  const url = typeof value === 'string' ? URL.parse(value) : null;
  return url && url.protocol === 'https:' && !url.username && !url.password && !url.port &&
    /(^|\.)(?:cdninstagram\.com|fbcdn\.net)$/.test(url.hostname) ? url.href : null;
}

const secureWebOrigin = (url: URL) => url.protocol === 'https:' ||
  (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));

export function instagramConfig(env: Record<string, string | undefined>, appOrigin: string,
  allowedOrigins: Iterable<string> = []): Config | null {
  const redirectUri = env.INSTAGRAM_REDIRECT_URI;
  const configId = env.INSTAGRAM_CONFIG_ID || undefined;
  const graphVersion = env.INSTAGRAM_GRAPH_VERSION || 'v27.0';
  // Before META_APP_ID, INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET held the Meta app used with INSTAGRAM_CONFIG_ID.
  const legacy = Boolean(configId) && !env.META_APP_ID && !env.META_APP_SECRET;
  const instagramId = legacy ? undefined : env.INSTAGRAM_APP_ID || undefined;
  const instagramSecret = legacy ? undefined : env.INSTAGRAM_APP_SECRET || undefined;
  const metaId = (legacy ? env.INSTAGRAM_APP_ID : env.META_APP_ID) || undefined;
  const metaSecret = (legacy ? env.INSTAGRAM_APP_SECRET : env.META_APP_SECRET) || undefined;
  if (!instagramId && !instagramSecret && !redirectUri && !configId && !metaId && !metaSecret && !env.INSTAGRAM_GRAPH_VERSION) return null;
  if ((instagramId || instagramSecret) && (!instagramId || !/^\d{1,32}$/.test(instagramId) || !instagramSecret)) {
    throw new Error('Set INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET together to the Instagram app ID and secret.');
  }
  if ((metaId || metaSecret || configId) && (!metaId || !/^\d{1,32}$/.test(metaId) || !metaSecret || !configId)) {
    throw new Error('Set META_APP_ID, META_APP_SECRET and INSTAGRAM_CONFIG_ID together for Meta business login.');
  }
  if (!redirectUri || (!instagramId && !configId)) {
    throw new Error('Set INSTAGRAM_REDIRECT_URI with an Instagram app (INSTAGRAM_APP_ID) or Meta business login (INSTAGRAM_CONFIG_ID).');
  }
  const callback = URL.parse(redirectUri);
  if (!callback || callback.protocol !== 'https:' || redirectUri !== callback.origin + callbackPath) {
    throw new Error(`INSTAGRAM_REDIRECT_URI must be an exact HTTPS URL ending in ${callbackPath}.`);
  }
  const web = new URL(appOrigin);
  if (!secureWebOrigin(web)) {
    throw new Error('APP_BASE_URL must use HTTPS for Instagram, except for loopback development.');
  }
  if (!/^v[1-9]\d{0,2}\.\d{1,2}$/.test(graphVersion)) throw new Error('INSTAGRAM_GRAPH_VERSION must be a Graph API version such as v27.0.');
  if (configId && !/^\d{1,32}$/.test(configId)) throw new Error('INSTAGRAM_CONFIG_ID must be a Meta configuration ID.');
  const alternateReturns = new Map<string, string>();
  for (const origin of allowedOrigins) {
    if (origin !== web.origin && secureWebOrigin(new URL(origin))) {
      alternateReturns.set(hash(origin), origin + '/instagram/return');
    }
  }
  return { redirectUri, webReturn: web.origin + '/instagram/return', alternateReturns, graphVersion,
    instagram: instagramId && instagramSecret ? { appId: instagramId, appSecret: instagramSecret } : undefined,
    meta: metaId && metaSecret && configId ? { appId: metaId, appSecret: metaSecret, configId } : undefined };
}

export function instagramRoute(method: string, url: URL) {
  if (method === 'GET' && url.pathname === callbackPath) return 'callback';
  if (method === 'POST') {
    switch (url.pathname) {
      case '/api/instagram/start': return 'start';
      case '/api/instagram/resolve': return 'resolve';
      case '/api/instagram/link': return 'link';
    }
  }
  return null;
}

function record(input: unknown): input is Json {
  return !!input && typeof input === 'object' && !Array.isArray(input);
}

function metaRecord(value: unknown): Json {
  if (!record(value) || value.error || value.error_type) throw new Error('Invalid Meta response.');
  if (!Object.hasOwn(value, 'data')) return value;
  if (!Array.isArray(value.data) || value.data.length !== 1 || !record(value.data[0])) throw new Error('Invalid Meta response.');
  return value.data[0];
}

function providerAccount(idValue: unknown, username: unknown) {
  const id = typeof idValue === 'number' && Number.isSafeInteger(idValue) ? String(idValue) : idValue;
  if (typeof id !== 'string' || !/^[1-9][0-9]{0,31}$/.test(id)) throw new Error('Invalid Meta user ID.');
  return { id, handle: handleSchema.parse(username).toLowerCase() };
}

class InstagramAccountSelection extends Error {}
class InstagramDataUseCheckupRequired extends Error {}

async function refusal(summary: string, response: Response) {
  const body: unknown = await response.json().catch(() => null);
  const error = record(body) && record(body.error) ? body.error : body;
  if (record(error) && error.error_subcode === 5258001) {
    return new InstagramDataUseCheckupRequired(`${summary} Meta requires Data Use Checkup (5258001).`);
  }
  const message = record(error) ? error.message ?? error.error_message : null;
  const detail = typeof message === 'string' ? ` ${message.slice(0, 300)}` : '';
  return new Error(`${summary} HTTP ${response.status}.${detail}`);
}

export async function verifyConnectedAccount(config: Config, code: string, fetchMeta: MetaFetch = fetch) {
  if (!config.meta) throw new Error('Meta business login is not configured.');
  const exchange = new URL(`https://graph.facebook.com/${config.graphVersion}/oauth/access_token`);
  exchange.search = new URLSearchParams({
    client_id: config.meta.appId, client_secret: config.meta.appSecret, code, redirect_uri: config.redirectUri,
  }).toString();
  const tokenResponse = await fetchMeta(exchange, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(8_000) });
  if (!tokenResponse.ok) throw await refusal('Meta rejected the exchange.', tokenResponse);
  const { access_token: token } = metaRecord(await tokenResponse.json());
  if (typeof token !== 'string' || !/^[A-Za-z0-9._~-]{1,8192}$/.test(token)) throw new Error('Invalid Meta access token.');

  const accounts = new URL(`https://graph.facebook.com/${config.graphVersion}/me/assigned_instagram_accounts`);
  accounts.search = new URLSearchParams({ fields: 'id,username', limit: '2' }).toString();
  const response = await fetchMeta(accounts, { method: 'GET', redirect: 'error',
    headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw await refusal('Meta refused to verify the account.', response);
  const result: unknown = await response.json();
  if (!record(result) || !Array.isArray(result.data)) throw new Error('Invalid Meta account response.');
  if (result.data.length !== 1 || (record(result.paging) && result.paging.next)) throw new InstagramAccountSelection();
  const [account] = result.data;
  if (!record(account)) throw new Error('Invalid Meta account response.');
  return providerAccount(account.id, account.username);
}

// Meta's /me field user_id is the professional account ID. The exchange may
// also return an app-scoped ID, which is a different field and is never stored.
export async function verifyInstagramAccount(config: Config, code: string, fetchMeta: MetaFetch = fetch) {
  if (!config.instagram) throw new Error('Instagram login is not configured.');
  const form = new FormData();
  form.set('client_id', config.instagram.appId);
  form.set('client_secret', config.instagram.appSecret);
  form.set('grant_type', 'authorization_code');
  form.set('redirect_uri', config.redirectUri);
  form.set('code', code);
  const exchange = await fetchMeta(new URL('https://api.instagram.com/oauth/access_token'), {
    method: 'POST', body: form, redirect: 'error', signal: AbortSignal.timeout(8_000),
  });
  if (!exchange.ok) throw await refusal('Meta rejected the exchange.', exchange);
  const exchanged = metaRecord(await exchange.json());
  const accessToken = exchanged.access_token;
  if (typeof accessToken !== 'string' || !/^[A-Za-z0-9._~-]{1,8192}$/.test(accessToken)) throw new Error('Invalid Meta access token.');

  const graphUrl = new URL(`https://graph.instagram.com/${config.graphVersion}/me`);
  graphUrl.searchParams.set('fields', 'user_id,username');
  graphUrl.searchParams.set('access_token', accessToken);
  const response = await fetchMeta(graphUrl, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw await refusal('Meta refused to verify the account.', response);
  const verified = metaRecord(await response.json());
  return providerAccount(verified.user_id, verified.username);
}

const ticketInvalid = () => new ApiError(410, 'instagram_ticket_invalid', 'Start again to verify your Instagram account.');
const linkConflict = () => new ApiError(409, 'instagram_link_conflict', 'This Instagram account cannot be linked to your sign-in.');

function readInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw gatewayFailure({ code: 'invalid_input' });
  return parsed.data;
}

type Ticket = { handle: string; tokenHash: string | null };
type Claim = { handle: string; owner: string; email: string; lease: string };

export function createInstagram(config: Config, admin: SupabaseClient,
  dependencies: { fetchMeta?: MetaFetch } = {}) {
  async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await admin.rpc(name, args);
    if (error?.message === 'instagram_ticket_invalid') throw ticketInvalid();
    if (error?.message === 'instagram_link_conflict') throw linkConflict();
    if (error) throw gatewayFailure(error);
    return data as T;
  }

  function handoff(returnUrl: string, result: { ticket: string } | { error: 'cancelled' | 'failed' | 'account_selection' | 'data_use_checkup' }, headers: Headers) {
    headers.set('Location', `${returnUrl}#${new URLSearchParams(result)}`);
    return new Response(null, { status: 303, headers });
  }

  return {
    async start(input: unknown, origin: string | null = null) {
      const body = readInput(startInput, input);
      // Instagram's login never offers Facebook, so signing in uses it whenever it's set up.
      const instagram = body.purpose === 'login' ? config.instagram : undefined;
      const meta = instagram ? undefined : config.meta;
      if (!instagram && !meta) throw gatewayFailure({ code: 'setup_required' });
      const originHash = body.platform === 'web' && origin ? hash(origin) : '';
      const alternate = config.alternateReturns.has(originHash) ? `.${originHash}` : '';
      const state = `${instagram ? 'instagram' : 'meta'}.${secret()}${alternate}`;
      await rpc('sc_instagram_start', { p_state: hash(state), p_platform: body.platform, p_challenge: body.challenge });
      const params = { redirect_uri: config.redirectUri, response_type: 'code', state };
      const authorizeUrl = new URL(instagram ? 'https://www.instagram.com/oauth/authorize' : 'https://www.facebook.com/dialog/oauth');
      authorizeUrl.search = new URLSearchParams(instagram
        ? { client_id: instagram.appId, ...params, scope, enable_fb_login: 'false' }
        : { client_id: meta!.appId, ...params, config_id: meta!.configId, display: 'popup', prompt: 'login', override_default_response_type: 'true' }).toString();
      return { authorizeUrl: authorizeUrl.toString() };
    },

    async callback(request: Request, url: URL, headers: Headers) {
      // TLS terminators must overwrite X-Forwarded-Proto, and the gateway must
      // receive the registered Host. Neither header is used to build redirects.
      const https = url.protocol === 'https:' || (url.protocol === 'http:' && request.headers.get('X-Forwarded-Proto') === 'https');
      if (!https || `https://${url.host}${url.pathname}` !== config.redirectUri || url.username || url.password) {
        throw gatewayFailure({ code: 'not_found' });
      }
      let returnUrl = config.webReturn;
      // Return only recognized failure codes to the app.
      const failed = (reason: unknown) => {
        console.error('Instagram callback failed:', reason instanceof Error ? reason.message : reason);
        return handoff(returnUrl, { error: reason instanceof InstagramDataUseCheckupRequired ? 'data_use_checkup' : 'failed' }, headers);
      };
      try {
        const states = url.searchParams.getAll('state');
        const state = url.search.length <= 8192 && states.length === 1 ? statePattern.exec(states[0]) : null;
        if (!state) return handoff(returnUrl, { error: 'failed' }, headers);
        const meta = state[1] === 'meta';
        const stateHash = hash(states[0]);
        const claimed = await rpc<Platform | null>('sc_instagram_claim', { p_state: stateHash });
        if (claimed !== 'native' && claimed !== 'web') return handoff(returnUrl, { error: 'failed' }, headers);
        returnUrl = claimed === 'native' ? nativeReturn : config.alternateReturns.get(state[2]) ?? returnUrl;

        const errors = url.searchParams.getAll('error');
        const codes = url.searchParams.getAll('code');
        if (errors.length === 1 && errors[0] === 'access_denied' && codes.length === 0) {
          return handoff(returnUrl, { error: 'cancelled' }, headers);
        }
        if (errors.length || codes.length !== 1 || !/^[\x21-\x7e]{1,4096}$/.test(codes[0])) {
          const said = ['error', 'error_description', 'error_message'].map(name => url.searchParams.get(name)?.slice(0, 200) ?? null);
          return failed(`Meta sent no usable code. ${JSON.stringify(said)}`);
        }
        const { id, handle } = meta ? await verifyConnectedAccount(config, codes[0], dependencies.fetchMeta)
          : await verifyInstagramAccount(config, codes[0], dependencies.fetchMeta);
        const ticket = secret();
        const issued = await rpc<boolean>(meta ? 'sc_instagram_issue_asset' : 'sc_instagram_issue',
          { p_state: stateHash, p_ticket: hash(ticket), p_instagram: id, p_handle: handle });
        if (!issued) return failed('The sign-in ticket could not be issued.');
        return handoff(returnUrl, { ticket }, headers);
      } catch (error) {
        return error instanceof InstagramAccountSelection ? handoff(returnUrl, { error: 'account_selection' }, headers) : failed(error);
      }
    },

    async resolve(input: unknown): Promise<Ticket> {
      const { ticket, verifier } = readInput(ticketInput, input);
      const proof = { p_ticket: hash(ticket), p_challenge: hash(verifier) };
      const result = await rpc<Ticket | Claim>('sc_instagram_resolve', proof);
      if ('tokenHash' in result) return result;

      const lease = { ...proof, p_lease: result.lease };
      try {
        const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: result.email });
        if (error?.code === 'user_not_found') throw ticketInvalid();
        if (error) throw gatewayFailure({ code: 'unavailable' });
        const tokenHash = data?.properties?.hashed_token;
        if (data.user?.id !== result.owner || data.properties?.verification_type !== 'magiclink'
          || !data.user.email_confirmed_at || data.user.is_anonymous
          || data.user.email?.trim().toLowerCase() !== result.email || !tokenHash) throw ticketInvalid();
        const finished = await rpc<boolean>('sc_instagram_finish_login', { ...lease, p_email: result.email, p_token_hash: tokenHash });
        if (!finished) throw ticketInvalid();
        return { handle: result.handle, tokenHash };
      } catch (failure) {
        await rpc('sc_instagram_finish_login', { ...lease, p_email: result.email, p_token_hash: null }).catch(() => undefined);
        throw failure;
      }
    },

    async link(input: unknown, actor: string) {
      const { ticket, verifier } = readInput(ticketInput, input);
      const handle = await rpc<string>('sc_instagram_link', { p_ticket: hash(ticket), p_challenge: hash(verifier), p_user: actor });
      return { handle };
    },
  };
}
