import { z } from 'zod';

export const creatorMapInput = z.strictObject({ retryOf: z.uuid().optional() });

export type MapProfile = { handle: string; name?: string | null; avatar?: string | null };
/** A city on the globe. */
export type Place = { name: string; lat: number; lng: number };
export type CreatorMatch = MapProfile & { reason: string; topics: string[]; place?: Place | null };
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

const query = z.string().trim().min(2).max(200);
export const placeSchema = z.strictObject({
  name: z.string().trim().min(1).max(80), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
});
export const askPlaceInput = z.strictObject({ query });
export const askCreatorsInput = z.strictObject({
  query, place: placeSchema.nullable(), exclude: inspoSuggestionsInput.shape.exclude,
});
export type AskPlace = { place: Place | null };
export type AskCreators = { creators: CreatorMatch[] };
