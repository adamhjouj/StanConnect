import { z } from 'zod';
import type { Me, ProfileInput } from './member';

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
  displayName: string | null; bio: string | null; stage: ProfileInput['stage'];
};

export type StanleyReply =
  | { status: 'pending' | 'failed' | 'unavailable' }
  | { status: 'ready'; answer: string; draft?: ProfileDraft };

/** Fills only the empty profile fields from Stanley's draft. Returns null when nothing would change. */
export function enrichProfile(me: Me, draft: ProfileDraft, city: string | null): { input: ProfileInput; filled: string[] } | null {
  const { profile, settings } = me;
  const filled: string[] = [];
  function pick<T>(label: string, current: T, next: T, empty: boolean) {
    if (!empty) return current;
    filled.push(label);
    return next;
  }
  const tags = (label: string, current: string[] | undefined, next: string[]) =>
    pick(label, current ?? [], next, !current?.length && next.length > 0);
  const input: ProfileInput = {
    expectedVersion: profile?.version ?? 0,
    displayName: pick('name', profile?.displayName ?? '', draft.displayName ?? '', !profile?.displayName && !!draft.displayName),
    bio: pick('bio', profile?.bio ?? '', draft.bio ?? '', !profile?.bio && !!draft.bio),
    city: pick('city', profile?.city ?? '', city?.slice(0, 64) ?? '', !profile?.city && !!city),
    timezone: profile?.timezone ?? 'America/Toronto',
    links: profile?.links ?? [],
    nicheTags: tags('niches', profile?.nicheTags, draft.nicheTags),
    formatTags: tags('formats', profile?.formatTags, draft.formatTags),
    stage: pick('stage', profile?.stage ?? null, draft.stage, !profile?.stage && !!draft.stage),
    strengthTags: tags('strengths', profile?.strengthTags, draft.strengthTags),
    needTags: tags('interests', profile?.needTags, draft.needTags),
    cardShare: profile?.cardShare ?? false,
    aiConsent: settings?.aiConsent ?? false,
    pairEvidenceConsent: settings?.pairEvidenceConsent ?? false,
    followerCount: settings?.followerCount ?? null,
    followerReportedAt: settings?.followerReportedAt ?? null,
    travelNote: settings?.travelNote ?? null,
  };
  return filled.length ? { input, filled } : null;
}
