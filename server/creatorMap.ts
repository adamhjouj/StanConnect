import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { placeSchema, type CreatorMapResult, type CreatorMapStatus, type InspoSuggestions } from '../web/lib/contracts/creator-map';
import { gatewayFailure } from '../web/lib/contracts/gateway';
import type { InstagramAvatarLookup } from './instagramAvatar';
import { stanleyRequest, stanleyRequestId, type StanleyConnection } from './stanley/ask';
import type { StanleyCache } from './stanleyCache';

export const text = (max: number) => z.string().trim().min(1).max(max);
export const handle = z.string().trim().toLowerCase().transform(value => value.replace(/^@/, ''))
  .pipe(z.string().regex(/^[a-z0-9._]{1,30}$/));
const matchSchema = z.object({ handle, name: text(65).nullish(), reason: text(300), topics: z.array(text(32)).max(3),
  // A bad place only takes the creator off the globe.
  place: placeSchema.nullish().catch(null) });
type Match = z.infer<typeof matchSchema>;
const answerSchema = z.object({ lane: text(140).nullable(), matches: z.array(matchSchema).max(5) });
/** How many creators Stanley names per page of suggestions, and how many of them the Stanley cache keeps per member. */
const PAGE = 5;
const POOL = 100;
const poolSchema = z.array(matchSchema).max(POOL);

type Job =
  | { status: 'unavailable' }
  | { status: 'pending' | 'failed'; handle: string; requestId: string }
  | { status: 'ready'; handle: string; result: CreatorMapResult };

async function projection(job: Job, avatar: Promise<string | null>, lookup: InstagramAvatarLookup): Promise<CreatorMapStatus> {
  if (job.status === 'ready') {
    const [profilePhoto, matches] = await Promise.all([
      avatar,
      Promise.all(job.result.matches.map(async match => ({ ...match, avatar: await lookup(match.handle) ?? match.avatar ?? null }))),
    ]);
    return { status: 'ready', result: { lane: job.result.lane, avatar: profilePhoto ?? job.result.avatar, matches } };
  }
  if (job.status === 'failed') return { status: 'failed', attemptId: job.requestId, avatar: await avatar };
  return { status: job.status, avatar: await avatar };
}

export function parseCreatorMatches(answer: string, subject: string) {
  const raw = answer.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const result = answerSchema.parse(JSON.parse(raw));
    const seen = new Set([subject]);
    return { ...result, matches: result.matches.filter(match => {
      if (seen.has(match.handle)) return false;
      seen.add(match.handle);
      return true;
    }) };
  } catch { return null; }
}

export function creatorMapPrompt(subject: string) {
  return [
    `Which creators make the most similar Instagram content to @${subject} (https://www.instagram.com/${subject}/)?`,
    'Look at their recent public content. Rank up to five other real creators by overlap in subjects, formats, storytelling and audience.',
    'Give each match a concrete explanation of what they have in common, grounded in public content you can identify. Confirm their current Instagram handle. Skip accounts you cannot verify. Never invent a handle or include the subject.',
    'Return one JSON object: {"lane":"one plain-language sentence describing the subject’s content, up to 140 characters", "matches":[{"handle":"instagram_handle", "name":"public display name or null", "reason":"specific shared content, up to 300 characters", "topics":["up to 3 short shared topics, each up to 32 characters"], "place":{"name":"the city they are based in, like Toronto, Canada", "lat":43.65, "lng":-79.38} or null if you cannot tell}]}',
    'Use an empty matches array if you found no credible matches, and null for lane if there is too little public content. Use no prose outside the JSON and the required request reference.',
  ].join('\n');
}

/**
 * Stanley's read of a member's videos: their lane and the creators who make the most similar content. He reads each
 * creator once: his answer is kept in the Stanley cache by their handle, and a member with that handle later gets it
 * back in `CACHED_MS`.
 */
export async function creatorMap(admin: SupabaseClient | null, connection: StanleyConnection | undefined, actor: string,
  accountHandle: string, retryOf: string | undefined, lookup: InstagramAvatarLookup, cache?: StanleyCache): Promise<CreatorMapStatus> {
  const asked = Date.now();
  const avatar = lookup(accountHandle.toLowerCase());
  if (!admin || !connection) return { status: 'unavailable', avatar: await avatar };
  const { data, error } = await admin.rpc('sc_creator_map_job', { p_user: actor, ...(retryOf ? { p_retry: retryOf } : {}) });
  if (error || !data) throw gatewayFailure(error);
  const current = data as Job;
  if (current.status !== 'pending') return projection(current, avatar, lookup);

  const { handle: subject, requestId } = current;
  const key = `creator-map:${subject}`;
  let result: CreatorMapResult | null = null;
  const cached = await cache?.get(key, answerSchema, asked);
  if (cached) result = { ...cached, avatar: null };
  else try {
    let response = await stanleyRequest(connection, requestId, undefined, 4_000);
    if (response.httpStatus === 404 && response.job.error === 'not_found') {
      response = await stanleyRequest(connection, requestId, creatorMapPrompt(subject), 4_000);
    }
    const { job, ok, httpStatus } = response;
    if (httpStatus >= 500 || httpStatus === 429 || job.error === 'stanley_busy' || (ok && job.status === 'pending')) {
      return { status: 'pending', avatar: await avatar };
    }
    if (ok && job.id === requestId && job.status === 'completed' && typeof job.answer === 'string') {
      const parsed = parseCreatorMatches(job.answer, subject);
      if (parsed) {
        result = { ...parsed, avatar: null };
        await cache?.put(key, parsed);
      }
    }
  } catch {
    return { status: 'pending', avatar: await avatar };
  }

  const finished = await admin.rpc('sc_creator_map_finish', { p_user: actor, p_request: requestId, p_result: result });
  if (finished.error || !finished.data) throw gatewayFailure(finished.error);
  return projection(finished.data as Job, avatar, lookup);
}

export function inspoSuggestionsPrompt(subject: string, exclude: string[]) {
  return [
    `Which creators would inspire the Instagram videos of @${subject} (https://www.instagram.com/${subject}/)?`,
    'Look at their recent public content. Suggest up to five other real creators they could learn from, with similar subjects, formats or storytelling.',
    ...(exclude.length ? [`Do not suggest any of these accounts: ${exclude.map(handle => '@' + handle).join(', ')}.`] : []),
    'Confirm each creator’s current Instagram handle. Skip accounts you cannot verify. Never invent a handle or include the subject.',
    'Return one JSON object: {"lane":null, "matches":[{"handle":"instagram_handle", "name":"public display name or null", "reason":"what this creator makes, in one short sentence up to 120 characters", "topics":["up to 3 short topics, each up to 32 characters"]}]}',
    'Use an empty matches array if you found no one new. Use no prose outside the JSON and the required request reference.',
  ].join('\n');
}

/**
 * One page of inspiration suggestions from Stanley. The first page reuses the member's creator map when it has matches.
 * Every creator he suggests after that joins the member's pool in the Stanley cache, kept by their handle. A page comes
 * from the pool in `CACHED_MS`, as the next creators in it the app hasn't shown or had picked, so a run-through gets the
 * same suggestions whatever was picked. He is asked for more only once the pool has none left.
 */
export async function inspoSuggestions(admin: SupabaseClient | null, connection: StanleyConnection | undefined, actor: string,
  subject: string, page: string, exclude: string[], lookup: InstagramAvatarLookup, cache?: StanleyCache): Promise<InspoSuggestions> {
  const asked = Date.now();
  if (!connection) return { status: 'unavailable' };
  if (!exclude.length) {
    const map = await creatorMap(admin, connection, actor, subject, undefined, lookup, cache);
    if (map.status === 'pending') return { status: 'pending' };
    if (map.status === 'ready' && map.result.matches.length) return { status: 'ready', suggestions: map.result.matches };
  }
  const skip = new Set(exclude);
  const unseen = (matches: Match[]) => matches.filter(match => !skip.has(match.handle)).slice(0, PAGE);
  const suggest = async (matches: Match[]): Promise<InspoSuggestions> => ({ status: 'ready',
    suggestions: await Promise.all(unseen(matches).map(async match => ({ ...match, avatar: await lookup(match.handle) }))) });
  const key = `suggestions:${subject}`;
  const pool = await cache?.get(key, poolSchema, asked) ?? [];
  if (unseen(pool).length) return suggest(pool);
  const id = stanleyRequestId(connection.apiKey, `inspo-suggestions:${actor}:${page}`);
  try {
    let response = await stanleyRequest(connection, id, undefined, 4_000);
    if (response.httpStatus === 404 && response.job.error === 'not_found') {
      response = await stanleyRequest(connection, id, inspoSuggestionsPrompt(subject, exclude), 4_000);
    }
    const { job, ok, httpStatus } = response;
    if (httpStatus >= 500 || httpStatus === 429 || job.error === 'stanley_busy' || (ok && job.status === 'pending')) {
      return { status: 'pending' };
    }
    const parsed = ok && job.id === id && job.status === 'completed' && typeof job.answer === 'string'
      ? parseCreatorMatches(job.answer, subject) : null;
    if (!parsed) return { status: 'failed' };
    const added = parsed.matches.filter(match => !pool.some(kept => kept.handle === match.handle));
    if (added.length && pool.length < POOL) await cache?.put(key, [...pool, ...added].slice(0, POOL));
    return suggest(parsed.matches);
  } catch {
    return { status: 'pending' };
  }
}
