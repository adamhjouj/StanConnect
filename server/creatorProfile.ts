import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { placeSchema, type CreatorProfileStatus, type Place } from '../web/lib/contracts/creator-map';
import { gatewayFailure } from '../web/lib/contracts/gateway';
import type { InstagramAvatarLookup } from './instagramAvatar';
import { stanleyRequest, stanleyRequestId, type StanleyConnection } from './stanley/ask';

const text = (max: number) => z.string().trim().min(1).max(max);
const answerSchema = z.object({ name: text(65).nullish().catch(null), about: text(280).nullish().catch(null),
  place: placeSchema.nullish().catch(null) });
type Row = { status: 'pending' | 'ready' | 'failed'; name: string | null; about: string | null; place: Place | null; requested_at: string };
type Profile = Pick<Row, 'name' | 'about' | 'place'>;
/** How long Stanley has before a lookup is given up on and may be asked again. His own limit is five minutes. */
const PATIENCE = 8 * 60_000;
/**
 * How long a creator Stanley already knows takes to come back: always this, so the app shows him looking them up for a
 * moment rather than the card flashing past.
 */
export const KNOWN_CREATOR_MS = 500;

/** Stanley's finished creator profiles, by handle, in Cloudflare KV: he looks each creator up once, for everyone. */
export type CreatorCache = {
  get: (handle: string) => Promise<Profile | null>;
  put: (handle: string, profile: Profile) => Promise<void>;
};

/**
 * The creator cache the hosted Worker serves at `base` (see server/hosted/worker.ts). Without one, as on a laptop, only
 * the database keeps profiles.
 */
export function createCreatorCache(base: string | undefined, request: typeof fetch = fetch): CreatorCache | undefined {
  if (!base) return undefined;
  const address = (handle: string) => new URL(`/creators/${encodeURIComponent(handle)}`, base);
  return {
    async get(handle) {
      const response = await request(address(handle), { signal: AbortSignal.timeout(2_000) });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`The creator cache answered ${response.status}.`);
      const found = answerSchema.parse(await response.json());
      return { name: found.name ?? null, about: found.about ?? null, place: found.place ?? null };
    },
    async put(handle, { name, about, place }) {
      const response = await request(address(handle), { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, about, place }), signal: AbortSignal.timeout(2_000) });
      if (!response.ok) throw new Error(`The creator cache answered ${response.status}.`);
    },
  };
}

/** One short question, so the answer is back while the member is still on the screen that asked. */
export function creatorProfilePrompt(handle: string) {
  return [
    `Who is the Instagram creator @${handle} (https://www.instagram.com/${handle}/)?`,
    'Look at their profile and their recent public content, and answer from what you find there.',
    'Return one JSON object: {"name":"their public name", "about":"what they make and are known for, in one or two plain sentences, up to 220 characters", "place":{"name":"the city they are based in, like Toronto, Canada", "lat":43.65, "lng":-79.38}}',
    'Use null for name, about or place when no public source says. Never guess a city. Use no prose outside the JSON and the required request reference.',
  ].join('\n');
}

export function parseCreatorProfile(answer: string) {
  try {
    // Stanley sometimes wraps the object in a code fence or a sentence.
    const found = answerSchema.parse(JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)));
    return found.name || found.about || found.place ? { name: found.name ?? null, about: found.about ?? null, place: found.place ?? null } : null;
  } catch { return null; }
}

/**
 * A creator's profile, looked up by Stanley the first time any member adds them and kept for everyone after, in the
 * creator cache and the database. The app polls this: the first call asks him, and later calls collect the answer under
 * the same request. A creator he already knows comes back in `KNOWN_CREATOR_MS`.
 */
export async function creatorProfile(admin: SupabaseClient, connection: StanleyConnection | undefined, actor: string, handle: string,
  lookup: InstagramAvatarLookup, ask: typeof stanleyRequest = stanleyRequest, cache?: CreatorCache): Promise<CreatorProfileStatus> {
  const asked = Date.now();
  const ready = async (profile: Profile): Promise<CreatorProfileStatus> =>
    ({ status: 'ready', profile: { handle, name: profile.name, about: profile.about, place: profile.place, avatar: await lookup(handle).catch(() => null) } });
  // A known creator: their photo link if it comes in time, else none and the app loads their photo by handle.
  const known = async (profile: Profile): Promise<CreatorProfileStatus> => {
    const due = new Promise<null>(resolve => setTimeout(() => resolve(null), Math.max(0, asked + KNOWN_CREATOR_MS - Date.now())));
    const avatar = await Promise.race([lookup(handle).catch(() => null), due]);
    await due;
    return { status: 'ready', profile: { handle, name: profile.name, about: profile.about, place: profile.place, avatar } };
  };
  const cached = await cache?.get(handle).catch(() => null);
  if (cached) return known(cached);

  const table = () => admin.from('creator_profiles');
  const found = await table().select('status,name,about,place,requested_at').eq('handle', handle).maybeSingle();
  if (found.error) throw gatewayFailure(found.error);
  let row = found.data as Row | null;
  // Kept from before the cache, or written to it too recently to read back yet: fill it in.
  if (row?.status === 'ready') {
    await cache?.put(handle, row).catch(() => {});
    return known(row);
  }
  if (!connection) return { status: 'unavailable' };
  const age = row ? Date.now() - Date.parse(row.requested_at) : Infinity;
  if (row?.status === 'failed' && age < PATIENCE) return { status: 'failed' };
  if (!row || row.status === 'failed' || age > PATIENCE) {
    const started = await table().upsert({ handle, status: 'pending', name: null, about: null, place: null, requested_by: actor,
      requested_at: new Date().toISOString(), finished_at: null }, { onConflict: 'handle' }).select('status,name,about,place,requested_at').single();
    if (started.error) throw gatewayFailure(started.error);
    row = started.data as Row;
  }
  const id = stanleyRequestId(connection.apiKey, `creator-profile:${handle}:${row.requested_at}`);
  const finish = async (profile: Profile | null) => {
    await table().update({ ...profile, status: profile ? 'ready' : 'failed', finished_at: new Date().toISOString() })
      .match({ handle, requested_at: row.requested_at });
    if (!profile) return { status: 'failed' as const };
    await cache?.put(handle, profile).catch(() => {});
    return ready(profile);
  };
  try {
    let response = await ask(connection, id, undefined, 4_000);
    if (response.httpStatus === 404 && response.job.error === 'not_found') response = await ask(connection, id, creatorProfilePrompt(handle), 4_000);
    const { job, ok, httpStatus } = response;
    if (httpStatus >= 500 || httpStatus === 429 || job.error === 'stanley_busy' || (ok && job.status === 'pending')) return { status: 'pending' };
    return finish(ok && job.status === 'completed' && typeof job.answer === 'string' ? parseCreatorProfile(job.answer) : null);
  } catch {
    return { status: 'pending' };
  }
}

/** What Stanley has found for these creators, by handle. */
export async function creatorProfiles(admin: SupabaseClient, handles: string[]) {
  if (!handles.length) return new Map<string, Profile>();
  const { data } = await admin.from('creator_profiles').select('handle,name,about,place').eq('status', 'ready').in('handle', handles);
  return new Map((data ?? []).map(({ handle, ...profile }) => [handle as string, profile as Profile]));
}
