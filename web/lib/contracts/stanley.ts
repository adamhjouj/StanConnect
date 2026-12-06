import { z } from 'zod';
import { profileInput, type Me, type ProfileInput } from './member';

const place = z.string().trim().min(1).max(80);
// History stays short so the whole Stanley prompt fits its 6,000-character limit.
const turn = z.strictObject({ from: z.enum(['me', 'stanley']), text: z.string().trim().min(1).max(600) });

// The Idempotency-Key names one Stanley request; repeat it with the same body to poll for the answer.
export const stanleyInput = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('chat'), message: z.string().trim().min(1).max(1000), history: z.array(turn).max(6),
    city: place.nullable() }),
  z.strictObject({ kind: z.literal('profile') }),
  z.strictObject({ kind: z.literal('nearby'), city: place }),
]);
export type StanleyInput = z.infer<typeof stanleyInput>;

export type ProfileDraft = Pick<ProfileInput, 'nicheTags' | 'formatTags' | 'strengthTags' | 'needTags'> & {
  displayName: string | null; bio: string | null; city: string | null; stage: ProfileInput['stage'];
};

export type StanleyReply =
  | { status: 'pending' | 'failed' | 'unavailable' }
  | { status: 'ready'; answer: string; draft?: ProfileDraft };

/** Fills only the empty profile fields from Stanley's draft. Returns null when nothing would change. */
export function enrichProfile(me: Me, draft: ProfileDraft): { input: ProfileInput; filled: string[] } | null {
  const current = profileInput(me);
  const filled: string[] = [];
  function pick<T extends string | string[]>(label: string, value: T, next: T | null) {
    if (value.length || !next?.length) return value;
    filled.push(label);
    return next;
  }
  const instagram = me.instagramHandle ? [`https://www.instagram.com/${me.instagramHandle}/`] : [];
  const stage = current.stage ?? draft.stage;
  if (stage && !current.stage) filled.push('creator stage');
  const input: ProfileInput = {
    ...current,
    displayName: pick('name', current.displayName, draft.displayName),
    bio: pick('bio', current.bio, draft.bio),
    city: pick('city', current.city, draft.city),
    links: pick('Instagram link', current.links, instagram),
    nicheTags: pick('niches', current.nicheTags, draft.nicheTags),
    formatTags: pick('formats', current.formatTags, draft.formatTags),
    stage,
    strengthTags: pick('strengths', current.strengthTags, draft.strengthTags),
    needTags: pick('interests', current.needTags, draft.needTags),
  };
  return filled.length ? { input, filled } : null;
}
