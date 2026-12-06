import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { formatInvite, gatewayFailure, gatewayRoute, idempotencyKey } from '../web/lib/contracts/gateway';
import { pairTemplate, parseEvidenceInput, promptVersion, schemaVersion, sourcesFor, type Operation } from '../web/lib/ai/evidence';
import { generate, openAiProvider, type Provider } from '../web/lib/ai/provider';
import { createInstagram, instagramConfig, instagramRoute } from './instagram';
import { createInstagramAvatarLookup, type InstagramAvatarLookup } from './instagramAvatar';
import { avatarPath, createAvatarImages } from './avatarImages';
import { createCreatorPlaces } from './creatorPlaces';
import { createCreatorFeed, type DiscoveryConfig } from './feed';
import { createLeaderboard } from './leaderboard';
import { creatorPlacement } from './placement';
import { askConnectPaths, createAskConnect } from './askConnect';
import { creatorMap, inspoSuggestions } from './creatorMap';
import { creatorProfile, creatorProfiles } from './creatorProfile';
import { createStanleyCache } from './stanleyCache';
import { createContactSearch, defaultContactSearchModel } from './contactSocials';
import { createConnections } from './connections';
import type { LinkContact } from '../web/lib/contracts/contacts';
import { onboardingSchema } from '../web/lib/contracts/onboarding';
import type { StanleyConnection } from './stanley/ask';
import { openAiNarrator } from './stanley/narrator';
import { stanleyReply } from './stanleyChat';
import type { StanleyInput } from '../web/lib/contracts/stanley';
import type { MessagePartner } from '../web/lib/contracts/round';
import { readMatchIntro, startMatchIntro, type IntroInput, type StudioDeps } from './studio/intro';
import { createMeet, meetCallbackPath } from './meet';
import { resetDemo } from './demoReset';
import { startPushQueue } from './pushes';

type Json = Record<string, unknown>;
type Environment = Record<string, string | undefined>;
type Config = {
  supabaseUrl: string;
  publishableKey: string;
  origin: string;
  allowedOrigins: Set<string>;
  hostname: string;
  port: number;
  secretKey?: string;
  openAiKey?: string;
  model?: string;
  contactSearchModel?: string;
  braveKey?: string;
  instagram: ReturnType<typeof instagramConfig>;
  stanley?: StanleyConnection;
  discovery?: DiscoveryConfig;
  studio?: { token: string; baseUrl: string };
  montage?: { url: string; key: string };
  google?: { clientId: string; clientSecret: string; redirectUri: string };
  /** Where Stanley's finished answers are kept in Cloudflare KV. The hosted Worker sets it; a laptop has none. */
  stanleyCacheUrl?: string;
  /** Lets a member take their own account back to before onboarding, to run through it again. Off unless asked for. */
  demoReset: boolean;
};

/** `/photos/<id>`: a meetup photo. `/api/meet/selfie/<ticket>`: the page it is taken on, and where that page sends it. */
const photoPath = /^\/photos\/([0-9a-f-]{36})$/;
const selfiePath = /^\/api\/meet\/selfie\/([0-9a-f-]{36})$/;

function origin(value: string | undefined, name: string) {
  if (!value) throw new Error(`${name} is required.`);
  try {
    const url = new URL(value);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password &&
      url.pathname === '/' && !url.hash && !url.search) return url.origin;
  } catch {
    // The configuration error identifies the variable without exposing its value.
  }
  throw new Error(`${name} must be an HTTP or HTTPS origin.`);
}

export function apiConfig(env: Environment): Config {
  const appOrigin = origin(env.APP_BASE_URL, 'APP_BASE_URL');
  const supabaseUrl = origin(env.EXPO_PUBLIC_SUPABASE_URL, 'EXPO_PUBLIC_SUPABASE_URL');
  const publishableKey = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!publishableKey) throw new Error('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is required.');
  const port = Number(env.STANCONNECT_API_PORT || 4318);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('STANCONNECT_API_PORT must be a valid TCP port.');
  const accountId = env.INSTAGRAM_DISCOVERY_ACCOUNT_ID;
  const accessToken = env.INSTAGRAM_DISCOVERY_ACCESS_TOKEN;
  const allowedOrigins = new Set([appOrigin, ...(env.STANCONNECT_ALLOWED_ORIGINS ?? '').split(',').map((value) => value.trim())
    .filter(Boolean).map((value) => origin(value, 'STANCONNECT_ALLOWED_ORIGINS'))]);
  const instagram = instagramConfig(env, appOrigin, allowedOrigins);
  const version = instagram?.graphVersion ?? 'v27.0';
  if ((accountId || accessToken) && (!accountId || !/^\d{1,30}$/.test(accountId) || !accessToken)) {
    throw new Error('Configure both Instagram Discovery credentials with a numeric account ID.');
  }
  return {
    supabaseUrl, publishableKey, origin: appOrigin, port, hostname: env.STANCONNECT_API_HOST || '127.0.0.1',
    allowedOrigins,
    secretKey: env.SUPABASE_SECRET_KEY, openAiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL,
    contactSearchModel: env.OPENAI_CONTACT_SEARCH_MODEL?.trim() || defaultContactSearchModel,
    braveKey: env.BRAVE_SEARCH_API_KEY?.trim() || undefined,
    instagram,
    discovery: accountId && accessToken ? { accountId, accessToken, version } : undefined,
    // Every member asks the same Stanley. Nothing assumes whose account is signed in to it.
    stanley: env.STANLEY_API_KEY ? { apiKey: env.STANLEY_API_KEY, baseUrl: env.STANLEY_API_URL } : undefined,
    studio: studioConfig(env),
    montage: env.MONTAGE_API_KEY
      ? { key: env.MONTAGE_API_KEY, url: origin(env.MONTAGE_API_URL || 'https://montage.typefloat.com', 'MONTAGE_API_URL') } : undefined,
    google: googleConfig(env),
    stanleyCacheUrl: env.STANLEY_CACHE_URL?.trim() || undefined,
    demoReset: env.STANCONNECT_DEMO_RESET === '1',
  };
}

function googleConfig(env: Environment) {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, GOOGLE_CALENDAR_REDIRECT_URI: redirectUri } = env;
  if (!clientId && !clientSecret && !redirectUri) return undefined;
  if (!clientId || !clientSecret || !redirectUri || URL.parse(redirectUri)?.pathname !== meetCallbackPath) {
    throw new Error(`Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_CALENDAR_REDIRECT_URI ending in ${meetCallbackPath}.`);
  }
  return { clientId, clientSecret, redirectUri };
}

function studioConfig(env: Environment) {
  const token = env.STANLEY_STUDIO_TOKEN?.trim();
  if (!token) return undefined;
  if (token.length < 20 || token.length > 8_192 || /\s/.test(token)) {
    throw new Error('STANLEY_STUDIO_TOKEN must be a bearer token.');
  }
  const raw = env.STANLEY_STUDIO_URL?.trim() || 'https://studio.getstanley.ai';
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('STANLEY_STUDIO_URL must be an HTTPS origin.');
  }
  const local = (url.hostname === '127.0.0.1' || url.hostname === 'localhost') && url.protocol === 'http:';
  if ((!local && url.protocol !== 'https:') || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('STANLEY_STUDIO_URL must be an HTTPS origin.');
  }
  return { token, baseUrl: url.origin };
}

const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } } as const;

async function userClient(request: Request, config: Config) {
  const token = request.headers.get('Authorization')?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
  if (!token || token.length > 8192) throw gatewayFailure({ code: 'unauthenticated' });
  const db = createClient(config.supabaseUrl, config.publishableKey, {
    ...options, global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await db.auth.getUser(token);
  if (error && (error.status === undefined || error.status >= 500)) throw gatewayFailure({ code: 'unavailable' });
  const user = data.user;
  const verifiedEmail = Boolean(user?.email_confirmed_at && user.email);
  // Facebook shares no email for some accounts, and signing in with it is enough on its own.
  const facebook = user?.identities?.some(identity => identity.provider === 'facebook') === true;
  if (error || !user || (!user.is_anonymous && !verifiedEmail && !facebook)) {
    throw gatewayFailure({ code: 'unauthenticated' });
  }
  // Without a verified email, only the database knows whether the account may open the app.
  return { db, actor: user.id, unverified: !verifiedEmail,
    onboarding: onboardingSchema.safeParse(user.user_metadata?.onboarding).data };
}

export async function boundedJson(request: Request): Promise<unknown> {
  const type = request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
  if (!request.body) return {};
  if (type !== 'application/json') throw gatewayFailure({ code: 'invalid_input' });
  const reader = request.body.getReader();
  const max = 16_384;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let body = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw gatewayFailure({ code: 'invalid_input' });
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch {
    throw gatewayFailure({ code: 'invalid_input' });
  } finally {
    reader.releaseLock();
  }
}

function asObject(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Json : null;
}

type Lease = { input: unknown; inputHash: string; leaseToken: string };

async function finishClaim(admin: SupabaseClient, operation: Operation, target: string, actor: string,
  lease: Lease, provider: Provider) {
  const args = { p_operation: operation, p_target: target, p_actor: actor, p_hash: lease.inputHash, p_lease: lease.leaseToken };
  try {
    const current = await admin.rpc('sc_ai_lease', args);
    if (current.error || current.data !== true) return;
    const generated = await generate(operation, lease.input, provider);
    await admin.rpc('sc_ai_lease', { ...args, p_result: generated.result, p_origin: generated.origin, p_error: generated.errorCode });
  } catch {
    // The database lease lets later requests recover from a failed worker without duplicate writes.
  }
}

function pairProjection(brief: unknown) {
  const data = asObject(brief) ?? {};
  const input = parseEvidenceInput(data.input, 'pair');
  return { status: data.status === 'redacted' ? 'redacted' : data.status === 'generating' ? 'generating'
    : data.status === 'ready' && data.origin === 'ai' ? 'ready' : 'fallback',
  origin: data.origin === 'ai' && data.result ? 'ai' : 'template',
  result: data.result ?? pairTemplate(input), sources: sourcesFor(input) };
}

export function createApi(config: Config, instagramDependencies: Parameters<typeof createInstagram>[2] & { avatarLookup?: InstagramAvatarLookup } = {},
  studioDependencies: StudioDeps = {}) {
  const admin = config.secretKey ? createClient(config.supabaseUrl, config.secretKey, options) : null;
  const provider = config.openAiKey && config.model && admin ? openAiProvider(config.openAiKey, config.model) : null;
  const searchContacts = config.openAiKey && config.contactSearchModel
    ? createContactSearch(config.openAiKey, config.contactSearchModel) : null;
  const { stanley } = config;
  const cache = createStanleyCache(config.stanleyCacheUrl);
  const { feed, activity } = createCreatorFeed(config.discovery, stanley, fetch, undefined, cache);
  const avatarLookup = instagramDependencies.avatarLookup ?? createInstagramAvatarLookup(config.discovery);
  const avatarImages = createAvatarImages(avatarLookup);
  const creatorPlaces = createCreatorPlaces(undefined, cache);
  const askConnect = config.openAiKey && config.contactSearchModel ? createAskConnect(config.openAiKey, config.contactSearchModel,
    avatarLookup, config.contactSearchModel === defaultContactSearchModel) : null;
  const instagram = config.instagram && config.secretKey ? createInstagram(config.instagram,
    createClient(config.supabaseUrl, config.secretKey, {
      ...options, global: { fetch: Object.assign((input: RequestInfo | URL, init?: RequestInit) => fetch(input, {
        ...init, signal: AbortSignal.any([AbortSignal.timeout(8_000), ...(init?.signal ? [init.signal] : [])]),
      }), { preconnect: fetch.preconnect }) },
    }), instagramDependencies) : null;
  const connections = admin ? createConnections({ admin, lookup: avatarLookup, braveKey: config.braveKey, cache,
    narrate: openAiNarrator(config.openAiKey, config.contactSearchModel, config.contactSearchModel === defaultContactSearchModel) }) : null;
  const meet = admin ? createMeet({ admin, openAiKey: config.openAiKey, model: config.model,
    discovery: config.discovery, montage: config.montage, google: config.google, braveKey: config.braveKey }) : null;

  return async function handle(request: Request): Promise<Response> {
    const headers = new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff', Vary: 'Origin' });
    const requestedOrigin = request.headers.get('Origin');
    try {
      // A creator's photo is public and an image request names no origin, so it is answered before the origin check.
      const { pathname } = new URL(request.url);
      const avatar = request.method === 'GET' ? avatarPath.exec(pathname) : null;
      if (avatar) return await avatarImages(avatar[1]!);
      // A meetup photo is shown by its unguessable address. The page it is taken on opens in the phone's browser, which
      // sends no session, so its one-time ticket stands in for one.
      const photo = request.method === 'GET' ? photoPath.exec(pathname) : null;
      const selfie = request.method === 'GET' || request.method === 'POST' ? selfiePath.exec(pathname) : null;
      if (photo || selfie) {
        if (!meet) throw gatewayFailure({ code: 'setup_required' });
        return photo ? await meet.photo(photo[1]!) : await meet.selfieRoute(request, selfie![1]!);
      }
      if (requestedOrigin !== null) {
        if (!config.allowedOrigins.has(requestedOrigin)) throw gatewayFailure({ code: 'forbidden' });
        headers.set('Access-Control-Allow-Origin', requestedOrigin);
      }
      const url = new URL(request.url);
      if (request.method === 'GET' && url.pathname === '/health') {
        return Response.json({ status: 'ok', ai: provider ? 'configured' : 'template',
          studio: config.studio ? 'configured' : 'setup_required' }, { headers });
      }
      if (request.method === 'OPTIONS') {
        const method = request.headers.get('Access-Control-Request-Method') ?? '';
        const requestedHeaders = request.headers.get('Access-Control-Request-Headers')?.toLowerCase().split(',') ?? [];
        if (!requestedOrigin || requestedHeaders.some((name) => !['authorization', 'content-type', 'idempotency-key'].includes(name.trim()))) {
          throw gatewayFailure({ code: 'forbidden' });
        }
        if (!instagramRoute(method, url)) gatewayRoute(method, url);
        headers.set('Vary', 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers');
        headers.set('Access-Control-Allow-Methods', method);
        headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key');
        headers.set('Access-Control-Max-Age', '600');
        return new Response(null, { status: 204, headers });
      }

      if (request.method === 'GET' && url.pathname === meetCallbackPath) {
        if (!meet) throw gatewayFailure({ code: 'setup_required' });
        return await meet.callback(url);
      }

      const instagramAction = instagramRoute(request.method, url);
      if (instagramAction) {
        if (!instagram) throw gatewayFailure({ code: 'setup_required' });
        if (instagramAction === 'callback') return await instagram.callback(request, url, headers);
        if (url.search) throw gatewayFailure({ code: 'invalid_input' });
        if (instagramAction === 'link') {
          const { actor } = await userClient(request, config);
          return Response.json({ data: await instagram.link(await boundedJson(request), actor) }, { headers });
        }
        const input = await boundedJson(request);
        const data = instagramAction === 'start' ? await instagram.start(input, requestedOrigin) : await instagram.resolve(input);
        return Response.json({ data }, { headers });
      }

      const route = gatewayRoute(request.method, url);
      const { db, actor, unverified, onboarding } = await userClient(request, config);
      const requestKey = route.readOnly ? undefined : idempotencyKey(request.headers.get('Idempotency-Key'));
      const body = route.validate(request.method === 'GET' ? null : await boundedJson(request));
      const path = route.path;
      const isCreatorMap = path[0] === 'me' && path[1] === 'creator-map';
      const isContactSearch = path[0] === 'me' && path[1] === 'contact-socials';
      const isSuggestions = path[0] === 'me' && path[1] === 'inspo-suggestions';
      const isPlaces = path[0] === 'me' && path[1] === 'creator-places';
      const isProfile = path[0] === 'me' && path[1] === 'creator-profile';
      const isStanley = path[0] === 'me' && path[1] === 'stanley';
      const isAsk = path[0] === 'me' && path[1] === 'ask';
      const isContacts = path[0] === 'me' && path[1] === 'contacts';
      const isAvatar = path[0] === 'me' && path[1] === 'avatar';
      const isNetworkActivity = path[0] === 'me' && path[1] === 'network-activity';
      if (path[0] === 'feed' || path[0] === 'inbox' || path[0] === 'meet' || isCreatorMap || isContactSearch
        || isContacts || isAvatar || isNetworkActivity || isSuggestions || isPlaces || isProfile || isAsk || isStanley) {
        const me = await db.rpc('sc_api', { p_method: 'GET', p_path: ['me'], p_body: {} });
        if (me.error || me.data?.error) throw gatewayFailure(me.error ?? me.data.error);
        const account = me.data?.data;
        if (account?.userId !== actor) throw gatewayFailure({ code: 'unauthenticated' });
        // Your Instagram profile photo. Its own read, so a slow lookup never holds up /me.
        if (isAvatar) return Response.json({ data: {
          avatar: account.instagramHandle ? await avatarLookup(account.instagramHandle.toLowerCase()) : null } }, { headers });
        if (isContactSearch) {
          if (!searchContacts) throw gatewayFailure({ code: 'setup_required' });
          const data = await searchContacts(actor, body.name as string, request.signal);
          return Response.json({ data }, { headers });
        }
        if (isContacts) {
          if (!connections) throw gatewayFailure({ code: 'setup_required' });
          const via = stanley && { connection: stanley, owner: { handle: account.instagramHandle, city: account.profile?.city } };
          const data = request.method === 'GET' ? await connections.read(actor, via)
            : request.method === 'POST' ? await connections.link(actor, body.contacts as LinkContact[], via, body.research === true)
            : await connections.unlink(actor, body.id as string | undefined, via);
          return Response.json({ data }, { headers });
        }
        if (isNetworkActivity) {
          if (!admin || !connections) throw gatewayFailure({ code: 'setup_required' });
          const circle = account.circle?.id;
          const [handles, groups] = await Promise.all([
            connections.instagramHandles(actor),
            circle && (account.membership?.status === 'admitted' || account.curator)
              ? admin.rpc('sc_creator_feed', { p_actor: actor, p_circle: circle })
              : null,
          ]);
          if (groups && (groups.error || !groups.data)) throw gatewayFailure(groups.error);
          const data = await activity([...handles, ...(groups?.data?.followed ?? [])], account.instagramHandle ?? null);
          return Response.json({ data }, { headers });
        }
        if (isAsk) {
          if (!askConnect) throw gatewayFailure({ code: 'setup_required' });
          const data = path[2] === 'place' ? await askConnect.place(actor, body.query as string, request.signal)
            : await askConnect.creators(actor, body as Parameters<typeof askConnect.creators>[1], request.signal);
          return Response.json({ data }, { headers });
        }
        if (isStanley) {
          const data = await stanleyReply(stanley, actor, account, requestKey!, body as StanleyInput);
          return Response.json({ data }, { status: data.status === 'pending' ? 202 : 200, headers });
        }
        if (isPlaces) {
          return Response.json({ data: await creatorPlaces(stanley, body.handles as string[]) }, { headers });
        }
        if (isProfile) {
          if (!admin) throw gatewayFailure({ code: 'setup_required' });
          const data = await creatorProfile(admin, stanley, actor, body.handle as string, avatarLookup, undefined, cache);
          return Response.json({ data }, { status: data.status === 'pending' ? 202 : 200, headers });
        }
        if (isSuggestions) {
          const data = account.instagramHandle
            ? await inspoSuggestions(admin, stanley, actor, account.instagramHandle.toLowerCase(), requestKey!,
              body.exclude as string[], avatarLookup, cache)
            : { status: 'unavailable' };
          return Response.json({ data }, { status: data.status === 'pending' ? 202 : 200, headers });
        }
        if (isCreatorMap) {
          const data = account.instagramHandle
            ? await creatorMap(admin, stanley, actor, account.instagramHandle, body.retryOf as string | undefined, avatarLookup, cache)
            : { status: 'unavailable' };
          // Each creator Stanley matched becomes an Inspo Edge, so Meet can match on shared inspiration.
          if ('result' in data) void connections?.inspire(actor, data.result.matches).then(null, () => {});
          return Response.json({ data }, { status: data.status === 'pending' ? 202 : 200, headers });
        }
        if (!admin) throw gatewayFailure({ code: 'setup_required' });
        // Anyone signed in reads the feed and joins an Inspo Group by its handle. Meet and the inbox need a group to be in.
        if (path[0] !== 'feed' && account.membership?.status !== 'admitted' && !account.curator) throw gatewayFailure({ code: 'forbidden' });
        if (path[0] === 'meet') {
          if (!meet || !account.circle?.id || account.membership?.status !== 'admitted') throw gatewayFailure({ code: 'forbidden' });
          const ctx = { actor, circle: account.circle.id, name: account.profile?.displayName || 'A creator',
            handle: account.instagramHandle ?? null };
          const data = path[1] === 'montage' ? path[2] ? await meet.debugMontageStatus(ctx, path[2])
            : request.method === 'GET' ? await meet.latestMontage(ctx)
            : await meet.debugMontage(ctx, { niches: account.profile?.nicheTags ?? [], formats: account.profile?.formatTags ?? [] })
            : path[2] === 'messages' ? request.method === 'GET' ? await meet.chat(ctx, path[1])
              : await meet.send(ctx, path[1], body.text as string, requestKey!)
            : path[2] === 'selfie' ? await meet.selfie(ctx, path[1])
            : request.method === 'GET' ? await meet.read(ctx)
            : path[1] === 'settings' ? await meet.settings(ctx, body as Parameters<typeof meet.settings>[1])
            : path[1] === 'calendar' ? meet.calendarUrl(ctx, body.challenge as string)
            : path[2] === 'suggest' ? await meet.suggest(ctx, path[1], body.name as string)
            : path[2] ? await meet.vote(ctx, path[1], body as Parameters<typeof meet.vote>[2])
            : await meet.want(ctx, path[1], body.want === true);
          return Response.json({ data }, { headers });
        }
        if (path[0] === 'inbox') {
          const inbox = await admin.rpc('sc_creator_inbox', { p_actor: actor });
          if (inbox.error || !inbox.data) throw gatewayFailure(inbox.error);
          return Response.json({ data: inbox.data }, { headers });
        }
        const groups = await admin.rpc('sc_creator_feed', {
          p_actor: actor, p_circle: account.circle?.id,
          ...(request.method === 'PUT' ? { p_handle: body.handle, p_following: body.following } : {}),
        });
        if (groups.error || !groups.data) throw gatewayFailure(groups.error);
        // Joining a group starts the newcomer's montage in Studio for the members already in it, without waiting for them.
        if (request.method === 'PUT' && body.following === true && typeof body.handle === 'string') {
          void meet?.joined({ actor, circle: account.circle?.id ?? null }, [body.handle]).catch(() => {});
        }
        if (path[1] && path[1] !== 'follow') {
          // The leaderboard is for admitted members of this Inspo Group.
          const handle = body.handle as string;
          if (!account.circle?.id || account.membership?.status !== 'admitted' || !(groups.data.followed as string[]).includes(handle)) {
            throw gatewayFailure({ code: 'forbidden' });
          }
          const board = createLeaderboard(admin);
          const ctx = { actor, circle: account.circle.id as string, name: account.profile?.displayName || 'A creator' };
          const data = path[1] === 'leaderboard' ? await board.read(ctx, handle)
            : path[1] === 'post' ? await board.post(ctx, handle, body.text as string, requestKey!)
            : await board.checkin(ctx, handle, { lat: body.lat as number, lng: body.lng as number });
          return Response.json({ data }, { headers });
        }
        // Each group also says who its creator is, where Stanley has looked them up.
        const [shown, profiles] = await Promise.all([feed(groups.data), creatorProfiles(admin, groups.data.followed as string[]).catch(() => new Map())]);
        const data = { ...shown, followed: shown.followed.map(group => {
          const profile = profiles.get(group.handle);
          return profile ? { ...group, name: profile.name, about: profile.about, place: profile.place?.name ?? null } : group;
        }) };
        return Response.json({ data }, { headers });
      }
      if (path.length === 2 && path[0] === 'me' && path[1] === 'placement') {
        if (!admin) throw gatewayFailure({ code: 'setup_required' });
        // Placement uses a service client, so first check that the database lets an account without an email in.
        if (unverified) {
          const { data, error } = await db.rpc('sc_api', { p_method: 'GET', p_path: ['me'], p_body: {} });
          if (error || data?.error) throw gatewayFailure(error ?? data.error);
          if (data?.data?.userId !== actor) throw gatewayFailure({ code: 'unauthenticated' });
        }
        const data = await creatorPlacement(admin, actor, body.inspirations as string[] | undefined);
        // Placement joins Inspo Groups too, so the members already in them get the newcomer's montage started.
        if (request.method === 'POST' && data.status === 'joined') {
          void meet?.joined({ actor }).catch(() => {});
        }
        return Response.json({ data }, { headers });
      }
      if (path.length === 2 && path[0] === 'me' && path[1] === 'reset') {
        if (!admin || !config.demoReset) throw gatewayFailure({ code: 'forbidden' });
        return Response.json({ data: await resetDemo(admin, actor) }, { headers });
      }
      if (path[0] === 'matches' && path[2] === 'partner') {
        const { data: partner, error } = await db.rpc('sc_message_partner', { p_match: path[1] });
        if (error) throw gatewayFailure(error);
        if (!partner) throw gatewayFailure({ code: 'not_found' });
        const data: MessagePartner = { name: partner.name, handle: partner.handle,
          avatar: partner.handle ? await avatarLookup(partner.handle) : null };
        return Response.json({ data }, { headers });
      }
      if (path[0] === 'matches' && path[2] === 'intro') {
        const match = await db.rpc('sc_api', { p_method: 'GET', p_path: ['matches', path[1]], p_body: {} });
        if (match.error || match.data?.error) throw gatewayFailure(match.error ?? match.data.error);
        if (!config.studio) throw gatewayFailure({ code: 'setup_required' });
        const intro = request.method === 'POST'
          ? await startMatchIntro(config.studio, {
            actor, matchId: path[1], requestId: requestKey!, input: body as IntroInput,
          }, studioDependencies)
          : await readMatchIntro(config.studio, { actor, matchId: path[1], requestId: path[3] }, studioDependencies);
        if (intro.status === 'editing') headers.set('Retry-After', '2');
        headers.set('Location', `/api/matches/${path[1]}/intro/${intro.id}`);
        return Response.json({ data: intro }, { status: intro.status === 'editing' ? 202 : 200, headers });
      }
      const { data: envelope, error } = await db.rpc('sc_api', {
        p_method: request.method, p_path: route.path, p_body: body, p_request_id: requestKey,
      });
      if (error) throw gatewayFailure(error);
      if (envelope?.error) throw gatewayFailure(envelope.error);
      if (!envelope || !Object.hasOwn(envelope, 'data')) throw gatewayFailure({ code: 'unavailable' });

      const isSummary = request.method === 'POST' && path.length === 2 && path[0] === 'me' && path[1] === 'summary';
      const isBrief = request.method === 'POST' && path.length === 3 && path[0] === 'matches' && path[2] === 'brief';
      let data: unknown = envelope.data;
      if ((isSummary || isBrief) && provider && admin && config.model) {
        const operation = isSummary ? 'summary' : 'pair';
        const target = isSummary ? actor : path[1];
        const claim = await admin.rpc('sc_ai_claim', { p_operation: operation, p_target: target, p_actor: actor,
          p_schema: schemaVersion, p_prompt: promptVersion, p_model: config.model,
          p_retry: body.retry === true && envelope.replayed !== true });
        if (claim.data) {
          const lease = claim.data as Lease;
          data = { ...asObject(data), status: 'generating', origin: 'template', approvedAt: null,
            result: isSummary ? asObject(envelope.data)?.result ?? null : null };
          void finishClaim(admin, operation, target, actor, lease, provider);
        }
      }

      const object = asObject(data);
      if (object && request.method === 'GET' && path.length === 1 && path[0] === 'me') {
        data = { ...object, ...(onboarding && { onboarding }), ...(config.demoReset && { demoReset: true }) };
      }
      if (isBrief) data = pairProjection(data);
      else if (object && request.method === 'GET' && ((path[0] === 'matches' && path.length === 2)
        || (path[0] === 'curator' && path[1] === 'matches' && path.length === 3))) {
        data = { ...object, brief: pairProjection(object.brief) };
      } else if (object && request.method === 'POST' && path[0] === 'invites' && (path.length === 1 || path[2] === 'reissue')) {
        data = formatInvite(object, config.origin);
      }
      return Response.json({ data }, { headers });
    } catch (failure) {
      const error = gatewayFailure(failure);
      return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
    }
  };
}

if (import.meta.main) {
  // Local keys for Stanley and for the montage Worker live in files of their own.
  for (const file of ['.env.stanley.local', '.env.montage.local']) if (Bun.env.APP_ENV === 'local' && existsSync(file)) loadEnvFile(file);
  const config = apiConfig(Bun.env);
  const handle = createApi(config);
  // JSON bodies stop at 16 KB in `boundedJson`. The server's own limit is higher only to let a meetup photo through.
  Bun.serve({ hostname: config.hostname, port: config.port, maxRequestBodySize: 1_000_000, fetch(request, server) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/me/contact-socials') server.timeout(request, 35);
    if (askConnectPaths.includes(pathname)) server.timeout(request, 60);
    return handle(request);
  } });
  console.info(`Stan Connect API listening on ${config.hostname}:${config.port}`);
  if (config.secretKey) startPushQueue(createClient(config.supabaseUrl, config.secretKey, options));
  if (!config.openAiKey || !config.model || !config.secretKey) console.info('AI provider is unconfigured. Evidence summaries and match briefs use templates.');
  if (!config.braveKey) console.info('BRAVE_SEARCH_API_KEY is unset. Meet deals no spots, because every spot needs a photo.');
}
