import { z } from 'zod';
import { placeSchema, type CreatorPlaces, type Place } from '../web/lib/contracts/creator-map';
import { stanleyRequest, stanleyRequestId, type StanleyConnection } from './stanley/ask';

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
 * for everyone who asks about them.
 */
export function createCreatorPlaces(ask: typeof stanleyRequest = stanleyRequest) {
  const known = new Map<string, Found>();

  async function lookup(connection: StanleyConnection, handle: string): Promise<Found | undefined> {
    const id = stanleyRequestId(connection.apiKey, `creator-place:${handle}`);
    try {
      let response = await ask(connection, id, undefined, 4_000);
      if (response.httpStatus === 404 && response.job.error === 'not_found') {
        response = await ask(connection, id, creatorPlacePrompt(handle), 4_000);
      }
      const { job, ok, httpStatus } = response;
      if (httpStatus >= 500 || httpStatus === 429 || job.error === 'stanley_busy' || (ok && job.status === 'pending')) return undefined;
      const found = ok && job.status === 'completed' && typeof job.answer === 'string' ? parseCreatorPlace(job.answer) : null;
      const result = found ?? nothing;
      known.set(handle, result);
      if (known.size > 2000) known.delete(known.keys().next().value!);
      return result;
    } catch {
      return undefined;
    }
  }

  return async function creatorPlaces(connection: StanleyConnection | undefined, handles: string[]): Promise<CreatorPlaces> {
    const unique = [...new Set(handles)];
    // Without Stanley nothing more will be found, so every creator is finished with what is already known.
    if (!connection) return { places: Object.fromEntries(unique.map(handle => [handle, nothing])), pending: [] };
    const answers = await Promise.all(unique.map(async handle => [handle, known.get(handle) ?? await lookup(connection, handle)] as const));
    return {
      places: Object.fromEntries(answers.filter((entry): entry is readonly [string, Found] => !!entry[1])),
      pending: answers.filter(([, found]) => !found).map(([handle]) => handle),
    };
  };
}
