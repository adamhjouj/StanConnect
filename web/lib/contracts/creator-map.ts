import { z } from 'zod';

export const creatorMapInput = z.strictObject({ retryOf: z.uuid().optional() });

export type MapProfile = { handle: string; name?: string | null; avatar?: string | null };
export type CreatorMatch = MapProfile & { reason: string; topics: string[] };
export type CreatorMapResult = { lane: string | null; matches: CreatorMatch[]; avatar: string | null };

export type CreatorMapStatus =
  | { status: 'unavailable' | 'pending'; avatar?: string | null }
  | { status: 'failed'; attemptId: string; avatar?: string | null }
  | { status: 'ready'; result: CreatorMapResult };
