import { DurableObject } from 'cloudflare:workers';
import { createHash } from 'node:crypto';

const port = 8080;
const readyAttempts = 150;

export class ReelFetcher extends DurableObject<Env> {
  #starting: Promise<void> | undefined;
  #chain: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    if (ctx.container?.running) {
      void ctx.blockConcurrencyWhile(() => ctx.container!.setInactivityTimeout(5 * 60_000));
    }
  }

  async fetch(request: Request) {
    const run = this.#chain.then(() => this.#forward(request));
    this.#chain = run.then(() => undefined, () => undefined);
    return run;
  }

  async #forward(request: Request) {
    this.#starting ??= this.#start().finally(() => {
      this.#starting = undefined;
    });
    await this.#starting;
    const url = new URL(request.url);
    url.protocol = 'http:';
    url.host = 'container';
    const forwarded = new Request(url, request);
    forwarded.headers.delete('host');
    return this.ctx.container!.getTcpPort(port).fetch(forwarded);
  }

  async #start() {
    const container = this.ctx.container;
    if (!container) throw new Error('The Instagram downloader is not configured.');
    const image = container.images.base;
    const stamp = createHash('sha256').update(image).digest('hex').slice(0, 32);
    if (container.running) {
      const info = await container.inspect();
      if (info?.labels?.montageImage !== stamp) await container.destroy();
    }
    if (!container.running) {
      const session = this.env.INSTAGRAM_SESSIONID?.trim();
      container.start({
        image,
        instance: 'basic',
        enableInternet: true,
        labels: { montageImage: stamp },
        env: {
          INSTANCE_ID: this.ctx.id.toString(),
          ...(session ? { INSTAGRAM_SESSIONID: session } : {}),
        },
      });
    }
    await container.setInactivityTimeout(5 * 60_000);
    const probe = container.getTcpPort(port);
    for (let attempt = 0; attempt < readyAttempts; attempt += 1) {
      try {
        const response = await probe.fetch('http://container/health', { signal: AbortSignal.timeout(1_000) });
        await response.body?.cancel();
        if (response.ok) return;
      } catch {
        // The process is still booting. Retry the readiness probe only.
      }
      await scheduler.wait(1_000);
    }
    throw new Error('The Instagram downloader did not become ready.');
  }
}
