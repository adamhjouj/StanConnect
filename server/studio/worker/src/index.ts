import { createHash, timingSafeEqual } from 'node:crypto';
import { studioConfigured } from './auth';
import { storeExport } from './export';
import { parseInstagramLink } from './instagram';
import { MontageJob, validId } from './job';
import { pastePage } from './page';
import { montagePrompt, requestDigest } from './prompt';
import { ReelFetcher } from './container';
import { MontageWorkflow } from './workflow';

export { MontageJob, MontageWorkflow, ReelFetcher };

const cors = {
  'access-control-allow-origin': 'https://studio.getstanley.ai',
  'access-control-allow-methods': 'PUT, OPTIONS',
  'access-control-allow-headers': 'content-type, x-export-token',
  'access-control-max-age': '600',
};

function json(value: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store', ...headers } });
}

function authorized(request: Request, secret: string | undefined) {
  if (!secret) return false;
  const given = createHash('sha256').update(request.headers.get('Authorization') ?? '').digest();
  const expected = createHash('sha256').update(`Bearer ${secret}`).digest();
  return timingSafeEqual(given, expected);
}

/**
 * The bytes a `Range: bytes=start-end` header asks for, or null for the whole file. iOS plays the pitch with AVPlayer,
 * which asks for ranges first and gives up on a server that only sends the file whole. Several ranges at once get the
 * whole file, which the standard allows.
 */
function byteRange(header: string | null, size: number): { offset: number; length: number } | null | 'unsatisfiable' {
  const match = header?.trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start >= size || end < start) return 'unsatisfiable';
  return { offset: start, length: end - start + 1 };
}

/** Where the iOS-playable copy of an exported montage is kept: `jobs/<id>/montage.mp4` → `jobs/<id>/montage-ios.mp4`. */
function playableKey(key: string) {
  return key.replace(/\.mp4$/, '-ios.mp4');
}

async function readJson(request: Request) {
  if (request.headers.get('Content-Type')?.split(';')[0]?.trim() !== 'application/json') return;
  const reader = request.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
  let size = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 32_768) {
        await reader.cancel().catch(() => undefined);
        return;
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch {
    return;
  } finally {
    reader.releaseLock();
  }
}

function montageInput(value: unknown) {
  const body = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  if (!body || !Object.keys(body).every(key => key === 'links' || key === 'name' || key === 'prompt')) return { error: 'Send links, and optionally a name and prompt.' };
  if (!Array.isArray(body.links) || body.links.length < 1 || body.links.length > 4) return { error: 'Send one to four Instagram links.' };
  const links: string[] = [];
  for (const link of body.links) {
    if (typeof link !== 'string') return { error: 'Each link must be a public Instagram reel or post.' };
    const parsed = parseInstagramLink(link);
    if ('error' in parsed) return { error: parsed.error };
    links.push(parsed.clip.url);
  }
  if (new Set(links).size !== links.length) return { error: 'Each Instagram link can only be included once.' };
  if (body.name !== undefined && (typeof body.name !== 'string' || body.name.trim().length > 80)) return { error: 'The name must be 80 characters or fewer.' };
  // No length rule of its own: readJson already caps the whole body at 32 KB, and Studio takes the brief plus an uncapped fact sheet.
  if (body.prompt !== undefined && typeof body.prompt !== 'string') return { error: 'The prompt must be text.' };
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : null;
  const prompt = montagePrompt(name ?? undefined, typeof body.prompt === 'string' ? body.prompt : undefined);
  return { links, name, prompt, digest: requestDigest(links, prompt, name) };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (request.method === 'GET' && pathname === '/health') {
      return json({
        status: 'ok',
        studio: studioConfigured(env) ? 'configured' : 'setup_required',
        instagram: env.INSTAGRAM_SESSIONID?.trim() ? 'session' : 'anonymous',
        browser: env.BROWSER ? 'configured' : 'setup_required',
      });
    }
    if (request.method === 'GET' && pathname === '/') {
      return new Response(pastePage(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    }

    const video = pathname.match(/^\/v1\/montages\/([\da-f-]{36})\/video$/i);
    const upload = pathname.match(/^\/v1\/montages\/([\da-f-]{36})\/export$/i);
    const jobPath = pathname.match(/^\/v1\/montages\/([\da-f-]{36})$/i);
    if (request.method === 'OPTIONS' && upload) return new Response(null, { status: 204, headers: cors });

    if (upload && request.method === 'PUT') {
      const id = upload[1].toLowerCase();
      if (!validId(id)) return json({ error: 'not_found' }, 404, cors);
      const key = await env.JOBS.getByName(id).exportAllowed(request.headers.get('x-export-token') ?? '');
      if (!key || !request.body) return json({ error: 'unauthorized' }, 401, cors);
      try {
        const size = await storeExport(env.MEDIA, key, request.body);
        return new Response(null, { status: 204, headers: { ...cors, 'x-montage-bytes': String(size) } });
      } catch {
        return json({ error: 'export_rejected' }, 422, cors);
      }
    }

    if (video && (request.method === 'GET' || request.method === 'HEAD')) {
      const id = video[1].toLowerCase();
      if (!validId(id)) return json({ error: 'not_found' }, 404);
      const result = await env.JOBS.getByName(id).video(url.searchParams.get('download'), authorized(request, env.MONTAGE_API_KEY));
      if (result.state === 'missing') return json({ error: 'not_found' }, 404);
      if (result.state === 'unauthorized') return json({ error: 'unauthorized' }, 401);
      if (result.state === 'not_ready') return json({ error: 'not_ready' }, 409, { 'Retry-After': '5' });
      // Studio exports Opus audio with the index at the end, which iOS won't play. Where a copy was made with AAC audio
      // and the index first (the video stream untouched), that copy is the one served.
      const stored = await env.MEDIA.head(playableKey(result.key)) ?? await env.MEDIA.head(result.key);
      if (!stored) return json({ error: 'not_found' }, 404);
      const headers = new Headers({
        'content-type': 'video/mp4',
        'content-disposition': 'attachment; filename="montage.mp4"',
        'cache-control': 'private, no-store',
        'accept-ranges': 'bytes',
      });
      const range = byteRange(request.headers.get('Range'), stored.size);
      if (range === 'unsatisfiable') {
        headers.set('content-range', `bytes */${stored.size}`);
        return new Response(null, { status: 416, headers });
      }
      const status = range ? 206 : 200;
      headers.set('content-length', String(range ? range.length : stored.size));
      if (range) headers.set('content-range', `bytes ${range.offset}-${range.offset + range.length - 1}/${stored.size}`);
      if (request.method === 'HEAD') return new Response(null, { status, headers });
      const object = await env.MEDIA.get(stored.key, range ? { range } : undefined);
      if (!object?.body) return json({ error: 'not_found' }, 404);
      return new Response(object.body, { status, headers });
    }

    if (!authorized(request, env.MONTAGE_API_KEY)) return json({ error: 'unauthorized' }, 401);
    if (request.method === 'GET' && jobPath) {
      const id = jobPath[1].toLowerCase();
      if (!validId(id)) return json({ error: 'not_found' }, 404);
      return env.JOBS.getByName(id).read();
    }
    if (request.method === 'POST' && pathname === '/v1/montages') {
      if (!studioConfigured(env)) return json({ error: 'setup_required' }, 503);
      const id = request.headers.get('Idempotency-Key')?.toLowerCase() ?? '';
      if (!validId(id)) return json({ error: 'idempotency_key_must_be_uuid_v4' }, 400);
      const input = montageInput(await readJson(request));
      if (!input || 'error' in input) return json({ error: 'invalid_input', message: input?.error ?? 'Expected JSON.' }, 400);
      const response = await env.JOBS.getByName(id).submit(
        { id, digest: input.digest, links: input.links, prompt: input.prompt, name: input.name },
        { jobId: id, links: input.links, prompt: input.prompt, name: input.name },
      );
      if (response.ok) console.info('studio_montage_accepted', id);
      return response;
    }
    return json({ error: 'not_found' }, 404);
  },
} satisfies ExportedHandler<Env>;
