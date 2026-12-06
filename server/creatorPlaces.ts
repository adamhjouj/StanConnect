import { z } from 'zod';
import { placeSchema, type CreatorPlaces, type Place } from '../web/lib/contracts/creator-map';
import { stanleyRequest, stanleyRequestId, type StanleyConnection } from './stanley/ask';
import type { StanleyCache } from './stanleyCache';

type Found = { place: Place | null; area: Place | null };
const nothing: Found = { place: null, area: null };
const answerSchema = z.object({ place: placeSchema.nullish().catch(null), area: placeSchema.nullish().catch(null) });

export function creatorPlacePrompt(handle: string) {
  return [
    `Where is the Instagram creator @${handle} (https://www.instagram.com/${handle}/) based?`,
    'Check their bio, website, recent posts and interviews.',
    'Return one JSON object: {"place":{"name":"the city they are based in, like Toronto, Canada", "lat":43.65, "lng":-79.38} or null, "area":{"name":"the country or region they are in, like Canada or Southern California", "lat":56.1, "lng":-106.3} or null}.',
    'place is only for a city a public source names. area is the country or region, at its rough centre, and can be given without a place. Use null rather than guess.',
    'Use no prose outside the JSON and the required request reference.',
  ].join('\n');
}

export function parseCreatorPlace(answer: string): Found | null {
  const raw = answer.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const { place, area } = answerSchema.parse(JSON.parse(raw));
    return { place: place ?? null, area: area ?? null };
  } catch { return null; }
}

/**
 * Where creators are based, looked up by Stanley in the background, one request per creator. His requests are keyed, so
 * the first read asks him and later reads collect the answer; a creator's whereabouts are public, so an answer is kept
 * for everyone who asks about them, in memory and in the Stanley cache, where a later read finds it in `CACHED_MS`.
 */
export function createCreatorPlaces(ask: typeof stanleyRequest = stanleyRequest, cache?: StanleyCache) {
  const known = new Map<string, Found>();
  // Creators the cache had nothing on, so a poll for them goes straight to Stanley's request.
  const missing = new Set<string>();
  const keep = (handle: string, found: Found) => {
    known.set(handle, found);
    if (known.size > 2000) known.delete(known.keys().next().value!);
    return found;
  };

  async function lookup(connection: StanleyConnection, handle: string, since: number): Promise<Found | undefined> {
    if (cache && !missing.has(handle)) {
      const cached = await cache.get(`place:${handle}`, answerSchema, since);
      if (cached) return keep(handle, { place: cached.place ?? null, area: cached.area ?? null });
      missing.add(handle);
      if (missing.size > 2000) missing.delete(missing.values().next().value!);
    }
    const id = stanleyRequestId(connection.apiKey, `creator-place:${handle}`);
    try {
      let response = await ask(connection, id, undefined, 4_000);
      if (response.httpStatus === 404 && response.job.error === 'not_found') {
        response = await ask(connection, id, creatorPlacePrompt(handle), 4_000);
      }
      const { job, ok, httpStatus } = response;
      if (httpStatus >= 500 || httpStatus === 429 || job.error === 'stanley_busy' || (ok && job.status === 'pending')) return undefined;
      const found = ok && job.status === 'completed' && typeof job.answer === 'string' ? parseCreatorPlace(job.answer) : null;
      // Only an answer is kept for good. One that couldn't be read is asked again after a restart.
      if (found) await cache?.put(`place:${handle}`, found);
      return keep(handle, found ?? nothing);
    } catch {
      return undefined;
    }
  }

  return async function creatorPlaces(connection: StanleyConnection | undefined, handles: string[]): Promise<CreatorPlaces> {
    const unique = [...new Set(handles)];
    // Without Stanley nothing more will be found, so every creator is finished with what is already known.
    if (!connection) return { places: Object.fromEntries(unique.map(handle => [handle, nothing])), pending: [] };
    const since = Date.now();
    const answers = await Promise.all(unique.map(async handle => [handle, known.get(handle) ?? await lookup(connection, handle, since)] as const));
    return {
      places: Object.fromEntries(answers.filter((entry): entry is readonly [string, Found] => !!entry[1])),
      pending: answers.filter(([, found]) => !found).map(([handle]) => handle),
    };
  };
}
