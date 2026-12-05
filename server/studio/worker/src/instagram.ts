const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const hosts = new Set(['instagram.com', 'www.instagram.com']);

export type InstagramClip = {
  url: string;
  shortcode: string;
  pk: string;
  kind: 'reel' | 'p' | 'tv';
};

export function shortcodeToPk(shortcode: string): string {
  const code = shortcode.length > 28 ? shortcode.slice(0, -28) : shortcode;
  let value = 0n;
  for (const char of code) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error('The Instagram link is not a reel or post.');
    value = value * 64n + BigInt(index);
  }
  return value.toString(10);
}

export function parseInstagramLink(raw: string): { clip: InstagramClip } | { error: string } {
  const trimmed = raw.trim();
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { error: 'Each link must be a public Instagram reel or post.' };
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (url.protocol !== 'https:' || url.username || url.password || !hosts.has(host) || (url.port !== '' && url.port !== '443')) {
    return { error: 'Each link must be a public Instagram reel or post.' };
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] === 'share' || parts[0] === 's') {
    return { error: 'Use the reel or post link. Share links do not identify the video.' };
  }
  let kind: InstagramClip['kind'] | null = null;
  let shortcode = '';
  if ((parts[0] === 'reel' || parts[0] === 'reels' || parts[0] === 'p' || parts[0] === 'tv') && parts[1]) {
    kind = parts[0] === 'p' ? 'p' : parts[0] === 'tv' ? 'tv' : 'reel';
    shortcode = parts[1];
  } else if (parts.length >= 3 && (parts[1] === 'reel' || parts[1] === 'reels') && parts[2]) {
    kind = 'reel';
    shortcode = parts[2];
  }
  if (!kind || !/^[A-Za-z0-9_-]{5,40}$/.test(shortcode)) {
    return { error: 'Each link must be an Instagram reel, post, or IGTV url.' };
  }
  const canonicalKind = kind === 'reel' ? 'reel' : kind;
  return {
    clip: {
      url: `https://www.instagram.com/${canonicalKind}/${shortcode}/`,
      shortcode,
      pk: shortcodeToPk(shortcode),
      kind,
    },
  };
}

type Version = { url: string; width: number };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function collectVersions(value: unknown, into: Version[]) {
  const record = asRecord(value);
  if (!record) {
    if (Array.isArray(value)) for (const entry of value) collectVersions(entry, into);
    return;
  }
  const versions = record.video_versions;
  if (Array.isArray(versions)) {
    for (const version of versions) {
      const item = asRecord(version);
      const url = item && typeof item.url === 'string' ? item.url : '';
      const width = item && typeof item.width === 'number' ? item.width : 0;
      if (url.startsWith('https://')) into.push({ url, width });
    }
  }
  for (const child of Object.values(record)) collectVersions(child, into);
}

export function videoUrlFromPayload(payload: unknown): string | null {
  const versions: Version[] = [];
  collectVersions(payload, versions);
  versions.sort((left, right) => right.width - left.width);
  return versions[0]?.url ?? null;
}

const cdnSuffixes = ['.cdninstagram.com', '.fbcdn.net', '.fbsbx.com', '.instagram.com'];

export function instagramCdnUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const allowed = host === 'instagram.com' || cdnSuffixes.some(suffix => host.endsWith(suffix));
  if (url.protocol !== 'https:' || url.username || url.password || !allowed || (url.port !== '' && url.port !== '443')) return null;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':')) return null;
  return url;
}

export const instagramAppId = '936619743392459';
export const graphqlDocId = '27130156389949648';

export function mediaInfoUrl(pk: string) {
  return `https://i.instagram.com/api/v1/media/${pk}/info/`;
}
