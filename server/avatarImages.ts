import { instagramCdnUrl } from './instagram';
import type { InstagramAvatarLookup } from './instagramAvatar';

/** `/avatars/<handle>`: a creator's profile photo, by Instagram handle. */
export const avatarPath = /^\/avatars\/([a-z0-9._]{1,30})$/;

const day = 24 * 60 * 60_000;
const largest = 1_000_000;
const kept = 400;

type Photo = { bytes: ArrayBuffer; type: string; expires: number };

/**
 * Creators' profile photos, served from here rather than from Instagram's CDN.
 *
 * Instagram's photo links are signed and expire within days, and the app stored them: once a link lapsed, the face was
 * blank. This looks up a fresh link by handle, fetches the photo once, keeps its bytes for a day and serves them with a
 * long cache, so the app can load any creator's face from one address that never expires. A handle with no photo, or
 * one Instagram won't show us, is a 404, which the app answers with the person's initials.
 */
export function createAvatarImages(lookup: InstagramAvatarLookup, request: typeof fetch = fetch) {
  const photos = new Map<string, Photo>();
  const missing = new Map<string, number>();
  const loading = new Map<string, Promise<Photo | null>>();

  async function load(handle: string): Promise<Photo | null> {
    const link = await lookup(handle);
    if (!link) return null;
    try {
      const response = await request(link, { headers: { Accept: 'image/*' }, signal: AbortSignal.timeout(5_000) });
      const type = response.headers.get('content-type') ?? '';
      // Only Instagram's own CDN, even after a redirect.
      if (!response.ok || !type.startsWith('image/') || (response.url && !instagramCdnUrl(response.url))) return null;
      const bytes = await response.arrayBuffer();
      if (!bytes.byteLength || bytes.byteLength > largest) return null;
      return { bytes, type, expires: Date.now() + day };
    } catch { return null; }
  }

  async function photo(handle: string) {
    const held = photos.get(handle);
    if (held && held.expires > Date.now()) return held;
    if ((missing.get(handle) ?? 0) > Date.now()) return held ?? null;
    let pending = loading.get(handle);
    if (!pending) {
      pending = load(handle).finally(() => loading.delete(handle));
      loading.set(handle, pending);
    }
    const fresh = await pending;
    if (!fresh) {
      // Keep serving a photo past its day rather than losing a face to one failed lookup.
      missing.set(handle, Date.now() + 10 * 60_000);
      if (missing.size > kept) missing.delete(missing.keys().next().value!);
      return held ?? null;
    }
    photos.delete(handle);
    photos.set(handle, fresh);
    if (photos.size > kept) photos.delete(photos.keys().next().value!);
    return fresh;
  }

  return async function serve(handle: string): Promise<Response> {
    const found = await photo(handle.toLowerCase());
    const headers = new Headers({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'cross-origin' });
    if (!found) {
      headers.set('Cache-Control', 'public, max-age=600');
      return new Response(null, { status: 404, headers });
    }
    headers.set('Content-Type', found.type);
    headers.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    return new Response(found.bytes, { headers });
  };
}
