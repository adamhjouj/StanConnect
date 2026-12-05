import { z } from 'zod';

const handle = z.string().regex(/^[a-z0-9._]{1,30}$/);
export const instagramHandleInput = z.string().trim().max(100).transform(value => value.toLowerCase()
  .replace(/^https?:\/\/(?:www\.)?instagram\.com\/([a-z0-9._]+)\/?$/, '$1')
  .replace(/^@/, '')).pipe(handle);

export const placementInput = z.strictObject({
  inspirations: z.array(instagramHandleInput).min(1).max(12).transform(values => [...new Set(values)]).optional(),
});

export type PlacementStatus =
  | { status: 'ready' | 'ineligible' | 'unconfigured' | 'joined' }
  | { status: 'pending' | 'failed'; inspirations: string[] };
