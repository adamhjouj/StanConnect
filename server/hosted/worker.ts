import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';

// Every setting the API reads (see .env.example) is a secret or variable on this Worker, and is passed to the container.
type Env = { API: DurableObjectNamespace<Api>; STANLEY_CACHE: KVNamespace } & Record<string, unknown>;
const port = 8080;
// Not a real host. The container's requests to it are handed to StanleyCache below, which has the KV binding it lacks.
const stanleyCache = 'stanley-cache.internal';

/**
 * Stanley's finished answers in Workers KV, for the API in the container (server/stanleyCache.ts): `GET /kv/<key>` reads
 * one and `PUT /kv/<key>` keeps one. Only the container reaches this; the public routes go to the default export.
 */
export class StanleyCache extends WorkerEntrypoint<Env> {
  async fetch(request: Request) {
    const { pathname } = new URL(request.url);
    let key = '';
    try { key = pathname.startsWith('/kv/') ? decodeURIComponent(pathname.slice(4)) : ''; } catch { /* Not a key. */ }
    if (!key || new TextEncoder().encode(key).length > 512) return new Response(null, { status: 400 });
    if (request.method === 'GET') {
      const value = await this.env.STANLEY_CACHE.get(key);
      return value === null ? new Response(null, { status: 404 })
        : new Response(value, { headers: { 'Content-Type': 'application/json' } });
    }
    if (request.method === 'PUT') {
      const value = await request.text();
      if (value.length > 256 * 1024) return new Response(null, { status: 413 });
      await this.env.STANLEY_CACHE.put(key, value);
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 405 });
  }
}
// ponytail: one container for everyone, because the API keeps sign-in attempts and running jobs in memory.
// It sleeps after two idle hours, which drops them. Move that state to Postgres before running more than one.
const idle = 2 * 60 * 60_000;

export class Api extends DurableObject<Env> {
  #starting: Promise<void> | undefined;

  async fetch(request: Request) {
    this.#starting ??= this.#start().finally(() => { this.#starting = undefined; });
    await this.#starting;
    const url = new URL(request.url);
    const protocol = url.protocol.slice(0, -1);
    url.protocol = 'http:';
    // The container port uses HTTP, but OAuth callbacks validate the public origin.
    const forwarded = new Request(url, request);
    forwarded.headers.set('Host', url.host);
    forwarded.headers.set('X-Forwarded-Proto', protocol);
    return this.ctx.container!.getTcpPort(port).fetch(forwarded);
  }

  async #start() {
    const container = this.ctx.container;
    if (!container) throw new Error('The API container is not configured.');
    // An intercept lasts as long as the container, and registering it again replaces it, so it is set on every start.
    await container.interceptOutboundHttp(stanleyCache, this.ctx.exports.StanleyCache);
    if (!container.running) {
      const settings = Object.entries(this.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string');
      container.start({ enableInternet: true, env: { ...Object.fromEntries(settings), STANLEY_CACHE_URL: `http://${stanleyCache}` } });
    }
    await container.setInactivityTimeout(idle);
    const probe = container.getTcpPort(port);
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        const response = await probe.fetch('http://container/health', { signal: AbortSignal.timeout(1_000) });
        await response.body?.cancel();
        if (response.ok) return;
      } catch {
        // Still booting.
      }
      await scheduler.wait(500);
    }
    throw new Error('The API did not start.');
  }
}

export default {
  fetch: (request: Request, env: Env) => env.API.getByName('api').fetch(request),
};
