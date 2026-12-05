import { instagramCdnUrl, mediaInfoUrl, videoUrlFromPayload, instagramAppId, type InstagramClip } from './instagram';
import { storeHashed, StudioError, type ClipFacts, type ClipMeta, type MediaStore } from './studio';

const maxClipBytes = 80 * 1024 * 1024;

type ReelNamespace = {
  getByName(name: string): { fetch(input: RequestInfo, init?: RequestInit): Promise<Response> };
};

async function readVideo(response: Response, label: string) {
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    throw new StudioError(`${label} did not return a video (${response.status}).`, response.status >= 500 || response.status === 429);
  }
  const type = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (type && !type.startsWith('video/') && type !== 'application/octet-stream' && type !== 'binary/octet-stream') {
    await response.body.cancel().catch(() => undefined);
    throw new StudioError(`${label} did not return a video.`, false);
  }
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxClipBytes) {
    await response.body.cancel().catch(() => undefined);
    throw new StudioError(`${label} did not return a video of an accepted size.`, false);
  }
  return response.body;
}

async function fetchCdn(fetchImpl: typeof fetch, raw: string) {
  let current = raw;
  for (let hop = 0; hop < 4; hop += 1) {
    const url = instagramCdnUrl(current);
    if (!url) throw new StudioError('The reel address was not an Instagram video.', false);
    const response = await fetchImpl(url, {
      redirect: 'manual',
      headers: { Referer: 'https://www.instagram.com/', 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(120_000),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => undefined);
      if (!location) throw new StudioError('The reel address was not an Instagram video.', false);
      current = new URL(location, url).toString();
      continue;
    }
    return readVideo(response, 'Instagram');
  }
  throw new StudioError('The reel address was not an Instagram video.', false);
}

async function fromSession(fetchImpl: typeof fetch, clip: InstagramClip, sessionId: string) {
  const response = await fetchImpl(mediaInfoUrl(clip.pk), {
    headers: {
      'User-Agent': 'Instagram 219.0.0.12.117 Android',
      'X-IG-App-ID': instagramAppId,
      Cookie: `sessionid=${sessionId}`,
      Accept: '*/*',
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 401 || response.status === 403 || response.status === 429) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) return null;
  const video = videoUrlFromPayload(payload);
  if (!video) return null;
  return fetchCdn(fetchImpl, video);
}

function text(value: unknown, limit: number) {
  if (typeof value !== 'string') return undefined;
  return value.replace(/https?:\S+/gi, ' ').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit) || undefined;
}

function tally(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function shown(value: unknown) {
  return typeof value === 'string' && /^[\d.,]{1,12}[KMB]?$/.test(value) ? value : undefined;
}

export function factsHeader(value: string | null): ClipFacts {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(decodeURIComponent(value ?? ''));
  } catch {
    return {};
  }
  if (!raw || typeof raw !== 'object') return {};
  const facts: ClipFacts = {
    postedOn: typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : undefined,
    caption: text(raw.caption, 220),
    creator: text(raw.creator, 80),
    handle: typeof raw.handle === 'string' && /^[A-Za-z0-9._]{1,30}$/.test(raw.handle) ? raw.handle : undefined,
    likes: tally(raw.likes),
    comments: tally(raw.comments),
    views: tally(raw.views),
    followers: shown(raw.followers),
    posts: shown(raw.posts),
    bio: text(raw.bio, 160),
  };
  return Object.fromEntries(Object.entries(facts).filter(([, fact]) => fact !== undefined));
}

async function fromContainer(reels: ReelNamespace, clip: InstagramClip) {
  const response = await reels.getByName('primary').fetch('http://reel/download', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: clip.url }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    const message = payload?.error || `Instagram download failed (${response.status}).`;
    throw new StudioError(message, response.status >= 500 || response.status === 429);
  }
  return {
    body: await readVideo(response, 'Instagram'),
    facts: factsHeader(response.headers.get('x-reel-facts')),
  };
}

export async function downloadClip(options: {
  bucket: MediaStore;
  reels: ReelNamespace;
  fetchImpl?: typeof fetch;
  sessionId?: string;
  jobId: string;
  index: number;
  clip: InstagramClip;
}): Promise<ClipMeta> {
  const fetchImpl = options.fetchImpl ?? fetch;
  let body: ReadableStream<Uint8Array> | null = null;
  let facts: ClipFacts = {};
  if (options.sessionId) body = await fromSession(fetchImpl, options.clip, options.sessionId).catch(() => null);
  if (!body) {
    const downloaded = await fromContainer(options.reels, options.clip);
    body = downloaded.body;
    facts = downloaded.facts;
  }
  const key = `jobs/${options.jobId}/source-${options.index}.mp4`;
  const stored = await storeHashed(options.bucket, key, body, 'video/mp4', maxClipBytes);
  return {
    mediaId: crypto.randomUUID(),
    name: `${options.clip.shortcode}.mp4`,
    mimeType: 'video/mp4',
    sizeBytes: stored.size,
    contentHash: stored.contentHash,
    key,
    ...facts,
  };
}
