import { z } from 'zod';

export const creatorMapInput = z.strictObject({ retryOf: z.uuid().optional() });

export type MapProfile = { handle: string; name?: string | null; avatar?: string | null };
/** A city on the globe. */
export type Place = { name: string; lat: number; lng: number };
/**
 * `place` is the city they are based in. `area` is the country or region they are in, at its rough centre, for when that
 * is all that is known so far: the globe shows them there, marked as rough, until Stanley finds the city.
 */
export type CreatorMatch = MapProfile & { reason: string; topics: string[]; place?: Place | null; area?: Place | null };
export type CreatorMapResult = { lane: string | null; matches: CreatorMatch[]; avatar: string | null };

export type CreatorMapStatus =
  | { status: 'unavailable' | 'pending'; avatar?: string | null }
  | { status: 'failed'; attemptId: string; avatar?: string | null }
  | { status: 'ready'; result: CreatorMapResult };

// The Idempotency-Key names a page of suggestions; repeat it with the same body to poll that page.
export const inspoSuggestionsInput = z.strictObject({
  exclude: z.array(z.string().regex(/^[a-z0-9._]{1,30}$/)).max(100),
});

export type InspoSuggestions =
  | { status: 'pending' | 'failed' | 'unavailable' }
  | { status: 'ready'; suggestions: CreatorMatch[] };

// Poll with the same handle until the status is no longer pending.
export const creatorProfileInput = z.strictObject({ handle: z.string().regex(/^[a-z0-9._]{1,30}$/) });
/** Who a creator is, as Stanley found it. Any part he could not confirm is null. */
export type CreatorProfile = { handle: string; name: string | null; about: string | null; place: Place | null; avatar: string | null };
export type CreatorProfileStatus =
  | { status: 'pending' | 'failed' | 'unavailable' }
  | { status: 'ready'; profile: CreatorProfile };

const query = z.string().trim().min(2).max(200);
export const placeSchema = z.strictObject({
  name: z.string().trim().min(1).max(80), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
});
export const askPlaceInput = z.strictObject({ query });
export const askCreatorsInput = z.strictObject({
  query, place: placeSchema.nullable(), exclude: inspoSuggestionsInput.shape.exclude,
});
export type AskPlace = { place: Place | null };

/** Creators whose city isn't known yet; Stanley looks each one up in the background. Poll with the same handles. */
export const creatorPlacesInput = z.strictObject({
  handles: z.array(z.string().regex(/^[a-z0-9._]{1,30}$/)).min(1).max(24),
});
/** What Stanley found for each handle he has finished with; `pending` names those he is still looking up. */
export type CreatorPlaces = { places: Record<string, { place: Place | null; area: Place | null }>; pending: string[] };
export type AskCreators = { creators: CreatorMatch[] };
