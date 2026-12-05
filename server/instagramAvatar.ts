import type { DiscoveryConfig } from './feed';
import { instagramCdnUrl } from './instagram';

export type InstagramAvatarLookup = (handle: string) => Promise<string | null>;

async function discoveryAvatar(config: DiscoveryConfig, handle: string, request: typeof fetch) {
  const url = new URL(`https://graph.facebook.com/${config.version}/${config.accountId}`);
  url.searchParams.set('fields', `business_discovery.username(${handle}){username,profile_picture_url}`);
  try {
    const response = await request(url, { headers: { Authorization: `Bearer ${config.accessToken}` },
      signal: AbortSignal.timeout(2_500), redirect: 'error' });
    if (!response.ok) return null;
    const { business_discovery: profile } = await response.json();
    return profile?.username?.toLowerCase() === handle ? instagramCdnUrl(profile.profile_picture_url) : null;
  } catch { return null; }
}

async function publicAvatar(handle: string, request: typeof fetch) {
  const profile = `https://www.instagram.com/${handle}/`;
  try {
    const response = await request(profile, { headers: { Accept: 'text/html' },
      signal: AbortSignal.timeout(3_000), redirect: 'error' });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('text/html')) return null;

    const metadata: { page?: string | null; canonical?: string | null; image?: string | null; twitterImage?: string | null } = {};
    let headComplete = false;
    const reader = new HTMLRewriter()
      .on('head', { element(tag) { tag.onEndTag(() => { headComplete = true; }); } })
      .on('head meta[property="og:url"]', { element(tag) { metadata.page = tag.getAttribute('content'); } })
      .on('head meta[property="og:image"]', { element(tag) { metadata.image = tag.getAttribute('content'); } })
      .on('head link[rel="canonical"]', { element(tag) { metadata.canonical = tag.getAttribute('href'); } })
      .on('head meta[name="twitter:image"]', { element(tag) { metadata.twitterImage = tag.getAttribute('content'); } })
      .transform(response).body?.getReader();
    if (!reader) return null;

    // The public page can include an entire post grid. Read only enough for the head metadata.
    try {
      let bytes = 0;
      while (!headComplete && bytes < 256 * 1024) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
      }
    } finally {
      await reader.cancel().catch(() => {});
    }

    const pageUrls = [metadata.page, metadata.canonical].filter((value): value is string => Boolean(value));
    if (!pageUrls.length || pageUrls.some(value => {
      const url = URL.parse(value);
      return !url || !['https://www.instagram.com', 'https://instagram.com'].includes(url.origin) ||
        url.pathname.toLowerCase().replace(/\/$/, '') !== `/${handle}`;
    })) return null;
    return instagramCdnUrl(metadata.image?.replace(/&(?:amp|#38|#x26);/gi, '&'))
      ?? instagramCdnUrl(metadata.twitterImage?.replace(/&(?:amp|#38|#x26);/gi, '&'));
  } catch { return null; }
}

export function createInstagramAvatarLookup(config?: DiscoveryConfig, request = fetch): InstagramAvatarLookup {
  const cached = new Map<string, { url: string | null; expires: number }>();
  const loading = new Map<string, Promise<string | null>>();

  async function load(handle: string) {
    const discovered = config && await discoveryAvatar(config, handle, request);
    const url = discovered || await publicAvatar(handle, request);
    cached.delete(handle);
    cached.set(handle, { url, expires: Date.now() + (url ? 30 * 60_000 : 2 * 60_000) });
    if (cached.size > 512) cached.delete(cached.keys().next().value!);
    return url;
  }

  return async handle => {
    if (!/^[a-z0-9._]{1,30}$/.test(handle) || handle === '.' || handle === '..') return null;
    const entry = cached.get(handle);
    if (entry && entry.expires > Date.now()) return entry.url;
    const pending = loading.get(handle);
    if (pending) return pending;
    const lookup = load(handle);
    loading.set(handle, lookup);
    try { return await lookup; }
    finally { loading.delete(handle); }
  };
}
