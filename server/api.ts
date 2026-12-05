import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { formatInvite, gatewayFailure, gatewayRoute, idempotencyKey } from '../web/lib/contracts/gateway';
import { pairTemplate, parseEvidenceInput, promptVersion, schemaVersion, sourcesFor, type Operation } from '../web/lib/ai/evidence';
import { generate, openAiProvider, type Provider } from '../web/lib/ai/provider';
import { createInstagram, instagramConfig, instagramRoute } from './instagram';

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
  instagram: ReturnType<typeof instagramConfig>;
};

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
  return {
    supabaseUrl, publishableKey, origin: appOrigin, port, hostname: env.STANCONNECT_API_HOST || '127.0.0.1',
    allowedOrigins: new Set([appOrigin, ...(env.STANCONNECT_ALLOWED_ORIGINS ?? '').split(',').map((value) => value.trim())
      .filter(Boolean).map((value) => origin(value, 'STANCONNECT_ALLOWED_ORIGINS'))]),
    secretKey: env.SUPABASE_SECRET_KEY, openAiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL,
    instagram: instagramConfig(env, appOrigin),
  };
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
  if (error || !data.user?.email_confirmed_at || !data.user.email || data.user.is_anonymous) {
    throw gatewayFailure({ code: 'unauthenticated' });
  }
  return { db, actor: data.user.id };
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

export function createApi(config: Config, instagramDependencies: Parameters<typeof createInstagram>[2] = {}) {
  const admin = config.secretKey ? createClient(config.supabaseUrl, config.secretKey, options) : null;
  const provider = config.openAiKey && config.model && admin ? openAiProvider(config.openAiKey, config.model) : null;
  const instagram = config.instagram && config.secretKey ? createInstagram(config.instagram,
    createClient(config.supabaseUrl, config.secretKey, {
      ...options, global: { fetch: Object.assign((input: RequestInfo | URL, init?: RequestInit) => fetch(input, {
        ...init, signal: AbortSignal.any([AbortSignal.timeout(8_000), ...(init?.signal ? [init.signal] : [])]),
      }), { preconnect: fetch.preconnect }) },
    }), instagramDependencies) : null;

  return async function handle(request: Request): Promise<Response> {
    const headers = new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff', Vary: 'Origin' });
    const requestedOrigin = request.headers.get('Origin');
    try {
      if (requestedOrigin !== null) {
        if (!config.allowedOrigins.has(requestedOrigin)) throw gatewayFailure({ code: 'forbidden' });
        headers.set('Access-Control-Allow-Origin', requestedOrigin);
      }
      const url = new URL(request.url);
      if (request.method === 'GET' && url.pathname === '/health') {
        return Response.json({ status: 'ok', ai: provider ? 'configured' : 'template' }, { headers });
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

      const instagramAction = instagramRoute(request.method, url);
      if (instagramAction) {
        if (!instagram) throw gatewayFailure({ code: 'setup_required' });
        if (instagramAction === 'callback') return await instagram.callback(request, url, headers);
        if (url.search) throw gatewayFailure({ code: 'invalid_input' });
        if (instagramAction === 'link') {
          const { actor } = await userClient(request, config);
          return Response.json({ data: await instagram.link(await boundedJson(request), actor) }, { headers });
        }
        const data = await instagram[instagramAction](await boundedJson(request));
        return Response.json({ data }, { headers });
      }

      const route = gatewayRoute(request.method, url);
      const { db, actor } = await userClient(request, config);
      const requestKey = route.readOnly ? undefined : idempotencyKey(request.headers.get('Idempotency-Key'));
      const body = route.validate(request.method === 'GET' ? null : await boundedJson(request));
      const { data: envelope, error } = await db.rpc('sc_api', {
        p_method: request.method, p_path: route.path, p_body: body, p_request_id: requestKey,
      });
      if (error) throw gatewayFailure(error);
      if (envelope?.error) throw gatewayFailure(envelope.error);
      if (!envelope || !Object.hasOwn(envelope, 'data')) throw gatewayFailure({ code: 'unavailable' });

      const path = route.path;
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
  const config = apiConfig(Bun.env);
  Bun.serve({ hostname: config.hostname, port: config.port, maxRequestBodySize: 16_384, fetch: createApi(config) });
  console.info(`Stan Connect API listening on ${config.hostname}:${config.port}`);
  if (!config.openAiKey || !config.model || !config.secretKey) console.info('AI provider is unconfigured. Evidence summaries and match briefs use templates.');
}
