import { z } from 'zod';

export const contactSearchInput = z.strictObject({
  name: z.string().trim().min(1).max(100).regex(/^[\p{L}\p{M} .,'’\p{Pd}]+$/u).regex(/\p{L}/u),
});

const sites = {
  'instagram.com': { platform: 'Instagram', profile: /^\/[a-z0-9._]{1,30}\/?$/i, reserved: /^(accounts|about|developer|direct|explore|p|reel|reels|stories|tv)$/i },
  'tiktok.com': { platform: 'TikTok', profile: /^\/@[a-z0-9._]{1,24}\/?$/i },
  // Older channels still go by youtube.com/name, /c/name and /user/name.
  'youtube.com': { platform: 'YouTube', profile: /^\/(?:@[\p{L}\p{N}_.-]+|channel\/UC[\w-]+|(?:c\/|user\/)?[\w.-]+)\/?$/u,
    reserved: /^(watch|shorts|results|playlist|feed|embed|live|gaming|premium|music|kids|tv|account|about|hashtag|post|clip|channel|c|user|upload|signin|logout|trending|t|s|ads|creators)$/i },
  'x.com': { platform: 'X', profile: /^\/[a-z0-9_]{1,15}\/?$/i, reserved: /^(home|explore|search|intent|share|i|settings|login|signup|tos|privacy|hashtag|messages|notifications)$/i },
  'linkedin.com': { platform: 'LinkedIn', profile: /^\/in\/[a-z0-9_-]+\/?$/i },
  'bsky.app': { platform: 'Bluesky', profile: /^\/profile\/[a-z0-9.-]{3,253}\/?$/i },
  'threads.com': { platform: 'Threads', profile: /^\/@[a-z0-9._]{1,30}\/?$/i },
} as const;

type SocialHost = keyof typeof sites;
export type SocialProfile = { platform: (typeof sites)[SocialHost]['platform']; account: string; url: string };
export const socialSearchDomains = [...Object.keys(sites), 'twitter.com', 'threads.net'];

export function socialProfile(value: string): SocialProfile | null {
  if (value.length > 512) return null;
  try {
    // Links typed on a contact card often come as instagram.com/handle or http://.
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : 'https://' + value);
    if (!/^https?:$/.test(url.protocol) || url.port || url.username || url.password) return null;
    let host = url.hostname.replace(/^www\./, '');
    if (host === 'twitter.com') host = 'x.com';
    if (host === 'threads.net') host = 'threads.com';
    if (!Object.hasOwn(sites, host)) return null;
    const site = sites[host as SocialHost];
    const path = decodeURIComponent(url.pathname).replace(/\/$/, '');
    const account = path.split('/').at(-1)!;
    if (!site.profile.test(path) || ('reserved' in site && site.reserved.test(account))) return null;
    const canonicalPath = path.startsWith('/channel/') ? path : path.toLowerCase();
    return { platform: site.platform, account, url: `https://${host}${canonicalPath}` };
  } catch {
    return null;
  }
}

const handlePaths: Record<string, string> = { instagram: 'instagram.com/', twitter: 'x.com/', x: 'x.com/', tiktok: 'tiktok.com/@',
  youtube: 'youtube.com/@', linkedin: 'linkedin.com/in/', threads: 'threads.com/@', bluesky: 'bsky.app/profile/' };

/**
 * The link for one entry on a contact card. iOS saves a social profile as a service and a username,
 * with a link like x-apple:handle that opens nothing, so the username is what says who they are.
 */
export function savedLink(entry: { url?: string; service?: string; username?: string }): string | null {
  const path = handlePaths[entry.service?.trim().toLowerCase() ?? ''];
  const username = entry.username?.trim().replace(/^@/, '');
  const made = path && username ? socialProfile('https://' + path + username)?.url : undefined;
  return made ?? (entry.url && entry.url.length <= 512 ? entry.url : null);
}

export function socialProfiles(urls: string[]): SocialProfile[] {
  const profiles = new Map<string, SocialProfile>();
  for (const url of urls) {
    const profile = socialProfile(url);
    if (profile) profiles.set(profile.url, profile);
  }
  return [...profiles.values()];
}
