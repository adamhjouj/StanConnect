import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createXXHash128 } from 'hash-wasm';
import { ApiError } from '../../src/api/errors';

// Stanley Studio's web client (studio.getstanley.ai) creates a project, uploads each clip,
// stores the landing prompt, then sends one Agents chat turn on
// /agents/agent-sdk-project-agent/:projectId. A rendered file is returned only when a later
// project, snapshot, or chat payload actually contains one.

const SINGLE_PUT_LIMIT = 16_777_216;
const MAX_CLIP_BYTES = 512 * 1024 * 1024;
const MAX_PART_BYTES = 32 * 1024 * 1024;

export type IntroClip = { url: string; name?: string; mimeType?: string };
export type IntroInput = { subjectName: string; clips: IntroClip[] };
export type StudioConnection = { token: string; baseUrl: string };
export type IntroStatus = 'editing' | 'ready' | 'failed';
export type IntroView = {
  id: string;
  status: IntroStatus;
  editorUrl: string | null;
  videoUrl: string | null;
  error: string | null;
};
export type StudioFetch = (input: string | URL, init?: RequestInit) => Promise<Response>;
export type StudioDeps = {
  fetch?: StudioFetch;
  resolveHost?: (hostname: string) => Promise<string[]>;
  connect?: (url: string, frame: string) => Promise<void>;
};

type Json = Record<string, unknown>;
type Metadata = {
  mediaId: string;
  contentHash: string;
  name: string;
  mediaType: 'video';
  mimeType: string;
  sizeBytes: number;
  lastModified: number;
};
type Durable = {
  durableVersion: 1;
  localRevision: 1;
  operationId: string;
  generationId: string;
  profileId: 'original-v1';
  contentHash: string;
};
type Job = IntroView & {
  actor: string;
  matchId: string;
  inputHash: string;
  projectId: string | null;
  mediaIds: string[];
  work: Promise<void>;
};

const jobs = new Map<string, Job>();

function jobKey(actor: string, matchId: string, requestId: string) {
  return `${actor}:${matchId}:${requestId}`;
}

export function resetIntroJobs() {
  jobs.clear();
}

export function introSettled(actor: string, matchId: string, requestId: string) {
  return jobs.get(jobKey(actor, matchId, requestId))?.work ?? Promise.resolve();
}

export function introPrompt(subjectName: string) {
  const name = subjectName.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
  return [
    `Cut a vertical 9:16 intro, under 12 seconds, that introduces ${name}.`,
    'Use only the attached clips. Put their name in one caption line.',
    'Keep their voice clear of music. Do not add facts that are not visible or spoken in the clips.',
  ].join(' ');
}

export async function contentHash(chunks: Uint8Array[]) {
  const hasher = await createXXHash128();
  hasher.init();
  let size = 0;
  for (const chunk of chunks) {
    hasher.update(chunk);
    size += chunk.byteLength;
  }
  return `xxh3-128:${size}:${hasher.digest()}`;
}

function viewOf(job: Job): IntroView {
  return { id: job.id, status: job.status, editorUrl: job.editorUrl, videoUrl: job.videoUrl, error: job.error };
}

function inputHash(input: IntroInput) {
  return createHash('sha256').update(JSON.stringify({
    subjectName: input.subjectName,
    clips: input.clips.map(clip => ({ url: clip.url, name: clip.name ?? null, mimeType: clip.mimeType ?? null })),
  })).digest('hex');
}

function asRecord(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Json : null;
}

function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function studioHeaders(token: string, json = true) {
  return {
    Authorization: `Bearer ${token}`,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  };
}

async function studioSend(fetchImpl: StudioFetch, url: string, token: string, body?: unknown, method = 'POST') {
  const response = await fetchImpl(url, {
    method,
    headers: studioHeaders(token, body !== undefined),
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.text();
  if (!response.ok) throw new ApiError(503, 'unavailable', `Stanley Studio rejected the request (${response.status}).`);
  if (!payload) return {};
  try {
    return asRecord(JSON.parse(payload)) ?? {};
  } catch {
    throw new ApiError(503, 'unavailable', 'Stanley Studio returned an unreadable response.');
  }
}

function editorUrl(baseUrl: string, projectId: string) {
  const url = new URL('/editor/', baseUrl);
  url.searchParams.set('project_id', projectId);
  return url.toString();
}

function agentUrl(baseUrl: string, projectId: string, token: string) {
  const url = new URL(`/agents/agent-sdk-project-agent/${encodeURIComponent(projectId)}`, baseUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('at', token);
  return url.toString();
}

function chatFrame(prompt: string) {
  const body = JSON.stringify({
    trigger: 'submit-message',
    messages: [{ id: crypto.randomUUID(), role: 'user', parts: [{ type: 'text', text: prompt }] }],
  });
  return JSON.stringify({
    id: crypto.randomUUID().replace(/-/g, '').slice(0, 8),
    type: 'cf_agent_use_chat_request',
    init: { method: 'POST', body },
  });
}

function isPublicAddress(address: string) {
  const mapped = address.toLowerCase().startsWith('::ffff:') ? address.slice(7) : address;
  const parts = mapped.split('.').map(part => Number(part));
  if (parts.length === 4 && parts.every(part => Number.isInteger(part) && part >= 0 && part <= 255)) {
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    return true;
  }
  const host = address.toLowerCase();
  if (host === '::' || host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('ff')) return false;
  if (/^fe[89ab]/.test(host)) return false;
  return host.includes(':');
}

async function assertPublicClip(raw: string, resolveHost: StudioDeps['resolveHost']) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiError(422, 'invalid_input', 'Clip URLs must be public HTTPS links.');
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const blocked = host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')
    || host === 'metadata.google.internal';
  if (url.protocol !== 'https:' || url.username || url.password || blocked
    || (url.port !== '' && url.port !== '443')) {
    throw new ApiError(422, 'invalid_input', 'Clip URLs must be public HTTPS links.');
  }
  const literal = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':');
  const addresses = literal ? [host] : await (resolveHost ?? defaultResolve)(host).catch(() => {
    throw new ApiError(422, 'invalid_input', 'The clip URL could not be reached.');
  });
  if (addresses.length === 0 || addresses.some(address => !isPublicAddress(address))) {
    throw new ApiError(422, 'invalid_input', 'Clip URLs must be public HTTPS links.');
  }
  return url;
}

async function defaultResolve(hostname: string) {
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map(record => record.address);
}

function videoMime(url: URL, header: string | null, declared?: string) {
  const fromHeader = header?.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (fromHeader.startsWith('video/')) return fromHeader;
  if (fromHeader && fromHeader !== 'application/octet-stream' && fromHeader !== 'binary/octet-stream') return null;
  if (declared?.startsWith('video/')) return declared;
  const path = url.pathname.toLowerCase();
  if (path.endsWith('.mp4') || path.endsWith('.m4v')) return 'video/mp4';
  if (path.endsWith('.mov')) return 'video/quicktime';
  if (path.endsWith('.webm')) return 'video/webm';
  return null;
}

async function downloadClip(clip: IntroClip, directory: string, deps: { fetch: StudioFetch; resolveHost: NonNullable<StudioDeps['resolveHost']> }) {
  let current = clip.url;
  let response: Response | null = null;
  for (let hop = 0; hop < 4; hop++) {
    const url = await assertPublicClip(current, deps.resolveHost);
    response = await deps.fetch(url.toString(), { redirect: 'manual', signal: AbortSignal.timeout(120_000) });
    if (response.status < 300 || response.status >= 400) break;
    const location = response.headers.get('location');
    await response.body?.cancel();
    if (!location) throw new ApiError(422, 'invalid_input', 'The clip URL could not be reached.');
    current = new URL(location, url).toString();
    response = null;
  }
  if (!response?.ok || !response.body) throw new ApiError(422, 'invalid_input', 'The clip URL could not be reached.');
  const mime = videoMime(new URL(current), response.headers.get('content-type'), clip.mimeType);
  if (!mime) throw new ApiError(422, 'invalid_input', 'Each clip must be a video.');
  const mediaId = crypto.randomUUID();
  const path = join(directory, mediaId);
  const file = await open(path, 'w');
  const hasher = await createXXHash128();
  hasher.init();
  let size = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_CLIP_BYTES) throw new ApiError(422, 'invalid_input', 'Each clip must be 512 MB or smaller.');
      hasher.update(value);
      let written = 0;
      while (written < value.byteLength) {
        const result = await file.write(value.subarray(written));
        if (result.bytesWritten <= 0) throw new ApiError(503, 'unavailable', 'Stanley Studio is temporarily unavailable.');
        written += result.bytesWritten;
      }
    }
  } finally {
    reader.releaseLock();
    await file.close();
  }
  if (size <= 0) throw new ApiError(422, 'invalid_input', 'Each clip must contain video bytes.');
  const name = (clip.name ?? decodeURIComponent(new URL(current).pathname.split('/').pop() || 'clip.mp4'))
    .replace(/[\\/\u0000-\u001f]/g, ' ').trim().slice(0, 120) || 'clip.mp4';
  const metadata: Metadata = {
    mediaId, contentHash: `xxh3-128:${size}:${hasher.digest()}`, name, mediaType: 'video', mimeType: mime,
    sizeBytes: size, lastModified: Date.now(),
  };
  return { path, metadata };
}

async function readExact(file: Awaited<ReturnType<typeof open>>, length: number, position: number) {
  const bytes = Buffer.alloc(length);
  let read = 0;
  while (read < length) {
    const result = await file.read(bytes, read, length - read, position + read);
    if (result.bytesRead <= 0) throw new ApiError(503, 'unavailable', 'The clip could not be read.');
    read += result.bytesRead;
  }
  return bytes;
}

function headerMap(value: unknown) {
  const record = asRecord(value) ?? {};
  const headers: Record<string, string> = {};
  for (const [key, entry] of Object.entries(record)) {
    if (typeof entry === 'string') headers[key] = entry;
  }
  return headers;
}

async function putBytes(fetchImpl: StudioFetch, url: string, headers: Record<string, string>, bytes: Uint8Array) {
  const response = await fetchImpl(url, {
    method: 'PUT', headers, body: Buffer.from(bytes), redirect: 'follow', signal: AbortSignal.timeout(120_000),
  });
  const payload = await response.text();
  return { ok: response.ok, status: response.status, payload };
}

async function finalizeAsset(fetchImpl: StudioFetch, baseUrl: string, token: string, projectId: string,
  metadata: Metadata, leaseId: string, durable?: Durable) {
  await studioSend(fetchImpl, `${baseUrl}/api/projects/${projectId}/assets/${metadata.mediaId}/finalize`, token, {
    metadata, ...(durable ? { ...durable, component: 'original' } : {}),
    proxyUploaded: false, sidecarUploaded: false, leaseId,
  });
}

async function multipartUpload(fetchImpl: StudioFetch, baseUrl: string, token: string, projectId: string,
  path: string, metadata: Metadata) {
  const durable: Durable = {
    durableVersion: 1, localRevision: 1, operationId: crypto.randomUUID(), generationId: crypto.randomUUID(),
    profileId: 'original-v1', contentHash: metadata.contentHash,
  };
  const root = `${baseUrl}/api/projects/${projectId}/assets/${metadata.mediaId}/proxy-multipart`;
  const session = await studioSend(fetchImpl, `${root}/initiate`, token, {
    metadata, contentType: metadata.mimeType, component: 'original', componentSizeBytes: metadata.sizeBytes,
    requireVerifiedOriginal: true, ...durable,
  });
  if (session.status === 'already-uploaded' || session.status === 'completed') return durable;
  const uploadId = text(session.uploadId);
  const partSize = session.partSizeBytes;
  if (session.status !== 'go' || !uploadId || typeof partSize !== 'number'
    || !Number.isSafeInteger(partSize) || partSize < 1 || partSize > MAX_PART_BYTES) {
    throw new ApiError(503, 'unavailable', 'Stanley Studio did not open a multipart upload.');
  }
  const parts: { partNumber: number; etag: string }[] = [];
  const file = await open(path, 'r');
  try {
    for (let offset = 0, partNumber = 1; offset < metadata.sizeBytes; partNumber++) {
      if (partNumber > 10_000) throw new ApiError(422, 'invalid_input', 'Each clip must be 512 MB or smaller.');
      const length = Math.min(partSize, metadata.sizeBytes - offset);
      const bytes = await readExact(file, length, offset);
      const partUrl = new URL(`${root}/part`);
      partUrl.searchParams.set('contentHash', metadata.contentHash);
      partUrl.searchParams.set('uploadId', uploadId);
      partUrl.searchParams.set('partNumber', String(partNumber));
      partUrl.searchParams.set('component', 'original');
      partUrl.searchParams.set('partBytes', String(length));
      for (const [key, value] of Object.entries(durable)) partUrl.searchParams.set(key, String(value));
      partUrl.searchParams.set('partSha256', createHash('sha256').update(bytes).digest('hex'));
      const uploaded = await putBytes(fetchImpl, partUrl.toString(), {
        ...studioHeaders(token, false), 'Content-Type': 'application/octet-stream',
      }, bytes);
      if (!uploaded.ok) throw new ApiError(503, 'unavailable', `Stanley Studio rejected the request (${uploaded.status}).`);
      const receipt = asRecord(JSON.parse(uploaded.payload));
      const etag = text(receipt?.etag);
      if (receipt?.partNumber !== partNumber || !etag) {
        throw new ApiError(503, 'unavailable', 'Stanley Studio returned an unreadable part receipt.');
      }
      parts.push({ partNumber, etag });
      offset += length;
    }
  } finally {
    await file.close();
  }
  await studioSend(fetchImpl, `${root}/complete`, token, {
    metadata, uploadId, parts, ...durable, component: 'original', componentSizeBytes: metadata.sizeBytes,
  });
  return durable;
}

async function uploadAsset(fetchImpl: StudioFetch, baseUrl: string, token: string, projectId: string,
  path: string, metadata: Metadata) {
  const initiated = await studioSend(fetchImpl,
    `${baseUrl}/api/projects/${projectId}/assets/${metadata.mediaId}/initiate`, token, {
      metadata, claimantId: crypto.randomUUID(), requireVerifiedOriginal: true,
    });
  if (initiated.status === 'already-finalized') return metadata.mediaId;
  if (initiated.status === 'leased-elsewhere') {
    throw new ApiError(503, 'unavailable', 'Stanley Studio is already uploading this clip.');
  }
  if (initiated.originalWithheld === true && initiated.alreadyUploaded !== true) {
    throw new ApiError(503, 'unavailable', 'Stanley Studio withheld the original clip.');
  }
  const leaseId = text(initiated.leaseId);
  if (!leaseId) throw new ApiError(503, 'unavailable', 'Stanley Studio did not lease the upload.');
  const uploadUrl = text(initiated.uploadUrl);
  const needsMultipart = initiated.originalIntegrityVersion === 1 || metadata.sizeBytes > SINGLE_PUT_LIMIT || !uploadUrl;
  if (!needsMultipart && uploadUrl) {
    const file = await open(path, 'r');
    try {
      const bytes = await readExact(file, metadata.sizeBytes, 0);
      const uploaded = await putBytes(fetchImpl, uploadUrl, headerMap(initiated.uploadHeaders), bytes);
      const tooLarge = uploaded.status === 413 || /entitytoolarge/i.test(uploaded.payload);
      if (!uploaded.ok && !tooLarge) throw new ApiError(503, 'unavailable', `Stanley Studio rejected the request (${uploaded.status}).`);
      if (uploaded.ok) {
        await finalizeAsset(fetchImpl, baseUrl, token, projectId, metadata, leaseId);
        return metadata.mediaId;
      }
    } finally {
      await file.close();
    }
  }
  const durable = await multipartUpload(fetchImpl, baseUrl, token, projectId, path, metadata);
  await finalizeAsset(fetchImpl, baseUrl, token, projectId, metadata, leaseId, durable);
  return metadata.mediaId;
}

const videoKeys = new Set(['downloadUrl', 'renderUrl', 'videoUrl', 'outputUrl', 'exportUrl']);

function excludeSourceUrls(value: unknown, excluded: Set<string>) {
  const record = asRecord(value);
  const urls = record ? asRecord(record.assetPublicUrls) : null;
  if (!urls) return;
  for (const entry of Object.values(urls)) if (typeof entry === 'string') excluded.add(entry);
}

function findVideoUrl(value: unknown, excluded: Set<string>, key?: string): string | null {
  if (typeof value === 'string' && key && videoKeys.has(key) && /^https:\/\//.test(value) && !excluded.has(value)) {
    return value;
  }
  const record = asRecord(value);
  if (record && (record.type === 'file' || record.type === 'media') && typeof record.url === 'string'
    && /\.(mp4|mov|webm|m4v)(?:$|\?)/i.test(record.url) && !excluded.has(record.url)) return record.url;
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = findVideoUrl(entry, excluded);
      if (found) return found;
    }
    return null;
  }
  if (!record) return null;
  for (const [childKey, child] of Object.entries(record)) {
    if (childKey === 'assetPublicUrls') continue;
    const found = findVideoUrl(child, excluded, childKey);
    if (found) return found;
  }
  return null;
}

async function pollVideo(connection: StudioConnection, projectId: string, deps: { fetch: StudioFetch },
  excluded: Set<string>) {
  for (const path of [
    `/api/projects/${projectId}`,
    `/api/projects/${projectId}/snapshot`,
    `/agents/agent-sdk-project-agent/${projectId}/get-messages`,
  ]) {
    const response = await deps.fetch(`${connection.baseUrl}${path}`, { headers: studioHeaders(connection.token, false) });
    if (!response.ok) {
      await response.body?.cancel();
      continue;
    }
    const payload = asRecord(await response.json().catch(() => null));
    if (!payload) continue;
    excludeSourceUrls(payload, excluded);
    const found = findVideoUrl(payload, excluded);
    if (found) return found;
  }
  return null;
}

async function defaultConnect(url: string, frame: string) {
  const socket = new WebSocket(url);
  const requestId = text(asRecord(JSON.parse(frame))?.id);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new ApiError(503, 'unavailable', 'Stanley Studio did not accept the intro prompt.')), 15_000);
    socket.addEventListener('open', () => { clearTimeout(timer); resolve(); });
    socket.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new ApiError(503, 'unavailable', 'Stanley Studio did not accept the intro prompt.'));
    });
  });
  socket.send(frame);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { socket.close(); resolve(); }, 5_000);
    socket.addEventListener('message', event => {
      let data: Json | null = null;
      try {
        data = asRecord(JSON.parse(String(event.data)));
      } catch {
        return;
      }
      if (data?.type !== 'cf_agent_use_chat_response' || data.id !== requestId) return;
      clearTimeout(timer);
      socket.close();
      if (data.error) reject(new ApiError(503, 'unavailable', 'Stanley Studio rejected the intro prompt.'));
      else resolve();
    });
  });
}

async function runIntro(job: Job, connection: StudioConnection, input: IntroInput, deps: StudioDeps) {
  const fetchImpl = deps.fetch ?? fetch;
  const resolveHost = deps.resolveHost ?? defaultResolve;
  for (const clip of input.clips) await assertPublicClip(clip.url, resolveHost);
  const directory = await mkdtemp(join(tmpdir(), 'stanconnect-intro-'));
  const prompt = introPrompt(input.subjectName);
  try {
    const created = await studioSend(fetchImpl, `${connection.baseUrl}/api/projects`, connection.token, {
      name: `Intro to ${input.subjectName}`.slice(0, 80), landingPrompt: prompt,
    });
    const projectId = text(created.projectId);
    if (!projectId) throw new ApiError(503, 'unavailable', 'Stanley Studio did not create a project.');
    job.projectId = projectId;
    job.editorUrl = editorUrl(connection.baseUrl, projectId);
    const clips = [];
    for (const clip of input.clips) {
      clips.push(await downloadClip(clip, directory, { fetch: fetchImpl, resolveHost }));
    }
    for (const clip of clips) {
      job.mediaIds.push(await uploadAsset(fetchImpl, connection.baseUrl, connection.token, projectId, clip.path, clip.metadata));
    }
    await studioSend(fetchImpl, `${connection.baseUrl}/api/projects/${projectId}/landing-prompt`, connection.token, {
      prompt,
      attachedAssets: clips.map(clip => ({ mediaId: clip.metadata.mediaId, name: clip.metadata.name })),
    });
    const frame = chatFrame(prompt);
    await (deps.connect ?? defaultConnect)(agentUrl(connection.baseUrl, projectId, connection.token), frame);
    const videoUrl = await pollVideo(connection, projectId, { fetch: fetchImpl }, new Set(input.clips.map(clip => clip.url)));
    if (videoUrl) {
      job.videoUrl = videoUrl;
      job.status = 'ready';
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function startMatchIntro(connection: StudioConnection, request: {
  actor: string; matchId: string; requestId: string; input: IntroInput;
}, deps: StudioDeps = {}) {
  const key = jobKey(request.actor, request.matchId, request.requestId);
  const hash = inputHash(request.input);
  const existing = jobs.get(key);
  if (existing) {
    if (existing.inputHash !== hash) throw new ApiError(409, 'idempotency_conflict', 'This request key was used with different input.');
    return viewOf(existing);
  }
  const job: Job = {
    id: request.requestId, actor: request.actor, matchId: request.matchId, inputHash: hash,
    status: 'editing', editorUrl: null, videoUrl: null, error: null, projectId: null, mediaIds: [],
    work: Promise.resolve(),
  };
  jobs.set(key, job);
  let failure: unknown;
  job.work = runIntro(job, connection, request.input, deps).catch(error => {
    failure = error;
    job.status = 'failed';
    job.error = error instanceof ApiError ? error.message : 'Stanley Studio is temporarily unavailable.';
  });
  await new Promise<void>(resolve => {
    const timer = setInterval(() => {
      if (!job.projectId && job.status !== 'failed') return;
      clearInterval(timer);
      resolve();
    }, 5);
  });
  if (!job.projectId) {
    jobs.delete(key);
    if (failure instanceof ApiError) throw failure;
    throw new ApiError(503, 'unavailable', job.error ?? 'Stanley Studio did not create a project.');
  }
  return viewOf(job);
}

export async function readMatchIntro(connection: StudioConnection, request: {
  actor: string; matchId: string; requestId: string;
}, deps: StudioDeps = {}) {
  const job = jobs.get(jobKey(request.actor, request.matchId, request.requestId));
  if (!job) throw new ApiError(404, 'not_found', 'This resource is unavailable.');
  if (job.status === 'editing' && job.projectId) {
    const videoUrl = await pollVideo(connection, job.projectId, { fetch: deps.fetch ?? fetch }, new Set());
    if (videoUrl) {
      job.videoUrl = videoUrl;
      job.status = 'ready';
      job.error = null;
    }
  }
  return viewOf(job);
}
