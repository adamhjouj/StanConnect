import type { z } from 'zod';

/**
 * How long an answer Stanley already gave takes to come back: always this, so the app shows him at work for a moment
 * rather than the result flashing in.
 */
export const CACHED_MS = 500;

/**
 * Stanley's finished answers in Cloudflare KV, kept by what they are about (`creator:nicktarmo`, `video:…`, `place:…`),
 * so he is asked about each thing once and the answer outlives the API's container. The hosted Worker serves it
 * (server/hosted/worker.ts). On a laptop there is none, and only the database and memory keep answers.
 */
export type StanleyCache = {
  /**
   * The kept answer, or null when there is none, it no longer fits `schema`, or the cache can't be reached. An answer
   * comes back no sooner than `CACHED_MS` after `since`, so lookups started together finish together.
   */
  get: <T>(key: string, schema: z.ZodType<T>, since?: number) => Promise<T | null>;
  /** Keeps an answer. A failure is ignored: the answer is still used, it just isn't kept. */
  put: (key: string, value: unknown) => Promise<void>;
};

/**
 * Anthony Sistilli (@asistilli) is researched live in the demo, every time. Nothing about him is read from or kept in the
 * cache: a key, a contact's name or a link that mentions him goes to Stanley.
 */
export function live(...about: (string | null | undefined)[]) {
  return about.some(text => !!text && /sistilli/i.test(text));
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));

/** Waits out the rest of `CACHED_MS` from `since`, for an answer kept somewhere other than the cache. */
export const cachedPause = (since: number) => sleep(since + CACHED_MS - Date.now());

export function createStanleyCache(base: string | undefined, request: typeof fetch = fetch): StanleyCache | undefined {
  if (!base) return undefined;
  const address = (key: string) => new URL(`/kv/${encodeURIComponent(key)}`, base);
  return {
    async get(key, schema, since = Date.now()) {
      if (live(key)) return null;
      let value;
      try {
        const response = await request(address(key), { signal: AbortSignal.timeout(2_000) });
        if (!response.ok) return null;
        const parsed = schema.safeParse(await response.json());
        if (!parsed.success) return null;
        value = parsed.data;
      } catch { return null; }
      await cachedPause(since);
      return value;
    },
    async put(key, value) {
      if (live(key)) return;
      try {
        await request(address(key), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value),
          signal: AbortSignal.timeout(2_000) });
      } catch {
        // Kept next time Stanley answers.
      }
    },
  };
}
