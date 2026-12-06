import { DurableObject } from 'cloudflare:workers';

// Every setting the API reads (see .env.example) is a secret or variable on this Worker, and is passed to the container.
type Env = { API: DurableObjectNamespace<Api> } & Record<string, unknown>;
const port = 8080;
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
    if (!container.running) {
      const settings = Object.entries(this.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string');
      container.start({ enableInternet: true, env: Object.fromEntries(settings) });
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
