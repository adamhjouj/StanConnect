import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { placeSchema, type CreatorProfileStatus, type Place } from '../web/lib/contracts/creator-map';
import { gatewayFailure } from '../web/lib/contracts/gateway';
import type { InstagramAvatarLookup } from './instagramAvatar';
import { stanleyRequest, stanleyRequestId, type StanleyConnection } from './stanley/ask';
import { cachedPause, type StanleyCache } from './stanleyCache';

const text = (max: number) => z.string().trim().min(1).max(max);
const answerSchema = z.object({ name: text(65).nullish().catch(null), about: text(280).nullish().catch(null),
  place: placeSchema.nullish().catch(null) });
const kept = answerSchema.transform(found => ({ name: found.name ?? null, about: found.about ?? null, place: found.place ?? null }));
type Row = { status: 'pending' | 'ready' | 'failed'; name: string | null; about: string | null; place: Place | null; requested_at: string };
type Profile = Pick<Row, 'name' | 'about' | 'place'>;
/** How long Stanley has before a lookup is given up on and may be asked again. His own limit is five minutes. */
const PATIENCE = 8 * 60_000;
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
 * Stanley cache and the database. The app polls this: the first call asks him, and later calls collect the answer under
 * the same request. A creator he already knows comes back in `CACHED_MS`.
 */
export async function creatorProfile(admin: SupabaseClient, connection: StanleyConnection | undefined, actor: string, handle: string,
  lookup: InstagramAvatarLookup, ask: typeof stanleyRequest = stanleyRequest, cache?: StanleyCache): Promise<CreatorProfileStatus> {
  const asked = Date.now();
  const key = `creator:${handle}`;
  const ready = async (profile: Profile): Promise<CreatorProfileStatus> =>
    ({ status: 'ready', profile: { handle, name: profile.name, about: profile.about, place: profile.place, avatar: await lookup(handle).catch(() => null) } });
  // A known creator comes with their photo link if it arrives in time. Otherwise the app loads their photo by handle.
  let photo: string | null = null;
  void lookup(handle).then(url => { photo = url; }, () => {});
  const known = (profile: Profile): CreatorProfileStatus =>
    ({ status: 'ready', profile: { handle, name: profile.name, about: profile.about, place: profile.place, avatar: photo } });
  const cached = await cache?.get(key, kept, asked);
  if (cached) return known(cached);

  const table = () => admin.from('creator_profiles');
  const found = await table().select('status,name,about,place,requested_at').eq('handle', handle).maybeSingle();
  if (found.error) throw gatewayFailure(found.error);
  let row = found.data as Row | null;
  // Kept from before the cache, or written to it too recently to read back yet: fill it in.
  if (row?.status === 'ready') {
    const profile = { name: row.name, about: row.about, place: row.place };
    await Promise.all([cache?.put(key, profile), cachedPause(asked)]);
    return known(profile);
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
    await cache?.put(key, profile);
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
