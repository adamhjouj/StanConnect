import { z } from 'zod';

export const creatorMapInput = z.strictObject({ retryOf: z.uuid().optional() });

export type MapProfile = { handle: string; name?: string | null; avatar?: string | null };
export type CreatorMatch = MapProfile & { reason: string; topics: string[] };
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
