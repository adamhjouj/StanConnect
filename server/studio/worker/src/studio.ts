import { createHash } from 'node:crypto';
import { createXXHash128 } from './xxhash';

const singlePutLimit = 16_777_216;
const maxPartBytes = 32 * 1024 * 1024;
export const studioOrigin = 'https://studio.getstanley.ai';

export type ClipFacts = {
  postedOn?: string;
  caption?: string;
  creator?: string;
  handle?: string;
  likes?: number;
  comments?: number;
  views?: number;
  followers?: string;
  posts?: string;
  bio?: string;
};

export type ClipMeta = ClipFacts & {
  mediaId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  contentHash: string;
  key: string;
};

type Json = Record<string, unknown>;
type Durable = {
  durableVersion: 1;
  localRevision: 1;
  operationId: string;
  generationId: string;
  profileId: 'original-v1';
  contentHash: string;
  sourceLifecycleRevision?: number;
};

function lifecycleRevision(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

export class StudioError extends Error {
  retryable: boolean;

  constructor(message: string, retryable = true) {
    super(message);
    this.name = 'StudioError';
    this.retryable = retryable;
  }
}

function asRecord(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Json : null;
}

function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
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

export type MediaUpload = {
  uploadPart(partNumber: number, value: Uint8Array): Promise<{ partNumber: number; etag: string }>;
  complete(uploadedParts: { partNumber: number; etag: string }[]): Promise<unknown>;
  abort(): Promise<void>;
};

export type MediaStore = {
  put(key: string, value: Uint8Array | ReadableStream, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  delete(key: string | string[]): Promise<unknown>;
  createMultipartUpload(key: string, options?: { httpMetadata?: { contentType?: string } }): Promise<MediaUpload>;
};

type HashSink = { update(data: Uint8Array): void };

function prefix(chunks: Uint8Array[], total: number, max: number) {
  const length = Math.min(total, max);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    const take = Math.min(chunk.byteLength, length - offset);
    out.set(chunk.subarray(0, take), offset);
    offset += take;
    if (offset >= length) break;
  }
  return out;
}

// R2 rejects a ReadableStream whose length it cannot see, including one wrapped to hash or check bytes.
export async function writeStream(bucket: MediaStore, key: string, body: ReadableStream<Uint8Array>, options: {
  contentType: string;
  maxBytes: number;
  tooLarge: string;
  empty?: string;
  partBytes?: number;
  minPartBytes?: number;
  inspect?: (head: Uint8Array) => void;
  hash?: HashSink;
}) {
  const partBytes = options.partBytes ?? 8 * 1024 * 1024;
  const minPartBytes = options.minPartBytes ?? 5 * 1024 * 1024;
  if (partBytes < minPartBytes || partBytes < 1) throw new StudioError('Storage cannot accept this clip.', false);
  const reader = body.getReader();
  let size = 0;
  let held: Uint8Array[] = [];
  let heldBytes = 0;
  let upload: MediaUpload | null = null;
  let inspected = false;
  const parts: { partNumber: number; etag: string }[] = [];
  let partNumber = 0;
  const takeHeld = () => {
    const bytes = new Uint8Array(heldBytes);
    let offset = 0;
    for (const chunk of held) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    held = [];
    heldBytes = 0;
    return bytes;
  };
  try {
    while (true) {
      const next = await reader.read();
      if (!next.done) {
        size += next.value.byteLength;
        if (size > options.maxBytes) throw new StudioError(options.tooLarge, false);
        options.hash?.update(next.value);
        held.push(next.value);
        heldBytes += next.value.byteLength;
      }
      const ended = next.done === true;
      if (!inspected && options.inspect && (ended || heldBytes >= 64)) {
        inspected = true;
        options.inspect(prefix(held, heldBytes, 64));
      }
      if (!ended && heldBytes < partBytes) continue;
      if (heldBytes === 0) break;
      const bytes = takeHeld();
      if (!upload && ended) {
        await bucket.put(key, bytes, { httpMetadata: { contentType: options.contentType } });
        break;
      }
      if (!ended && bytes.byteLength < minPartBytes) throw new StudioError('Storage cannot accept this clip.', false);
      upload ??= await bucket.createMultipartUpload(key, { httpMetadata: { contentType: options.contentType } });
      partNumber += 1;
      if (partNumber > 10_000) throw new StudioError(options.tooLarge, false);
      const uploaded = await upload.uploadPart(partNumber, bytes);
      parts.push({ partNumber: uploaded.partNumber, etag: uploaded.etag });
      if (ended) break;
    }
    if (upload) await upload.complete(parts);
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    if (upload) await upload.abort().catch(() => undefined);
    await bucket.delete(key).catch(() => undefined);
    throw error;
  }
  if (size <= 0) {
    await bucket.delete(key).catch(() => undefined);
    throw new StudioError(options.empty ?? 'Instagram did not return a video.', false);
  }
  return { size };
}

export async function storeHashed(bucket: MediaStore, key: string, body: ReadableStream<Uint8Array>, contentType: string, maxBytes: number,
  limits?: { partBytes?: number; minPartBytes?: number }) {
  const hasher = await createXXHash128();
  hasher.init();
  const stored = await writeStream(bucket, key, body, {
    contentType,
    maxBytes,
    tooLarge: 'Each clip must be 80 MB or smaller.',
    empty: 'Instagram did not return a video.',
    partBytes: limits?.partBytes,
    minPartBytes: limits?.minPartBytes,
    hash: hasher,
  });
  return { size: stored.size, contentHash: `xxh3-128:${stored.size}:${hasher.digest()}` };
}

export function editorUrl(baseUrl: string, projectId: string) {
  const url = new URL('/editor/', baseUrl);
  url.searchParams.set('project_id', projectId);
  return url.toString();
}

export function agentUrl(baseUrl: string, projectId: string, readToken: string) {
  const url = new URL(`/agents/agent-sdk-project-agent/${encodeURIComponent(projectId)}`, baseUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  // The editor's `at` query is the project read token from /access-token, not the Clerk session.
  url.searchParams.set('at', readToken);
  return url.toString();
}

export function projectReadToken(payload: Json) {
  const readToken = text(payload.readToken);
  if (readToken) return readToken;
  const present = ['token', 'readToken', 'expiresAt'].filter(key => payload[key] != null).join(', ');
  throw new StudioError(`Stanley Studio did not mint a project read token${present ? ` (${present})` : ''}.`, false);
}

export function chatFrame(prompt: string) {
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

function failureDetail(payload: string) {
  const code = payload.match(/<Code>([^<]{1,80})<\/Code>/)?.[1];
  const xmlMessage = payload.match(/<Message>([^<]{1,160})<\/Message>/)?.[1];
  if (code || xmlMessage) return [code, xmlMessage].filter(Boolean).join(': ');
  try {
    const parsed = asRecord(JSON.parse(payload));
    const parts = [parsed?.code, parsed?.error, parsed?.message, parsed?.reason]
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
      .map(part => part.replace(/https?:\/\/\S+/gi, '[url]').slice(0, 120));
    if (parts.length) return parts.join(': ').slice(0, 180);
  } catch {
    // The body is not JSON. A plain error string is still useful.
  }
  const plain = payload.replace(/[\u0000-\u001f]/g, ' ').replace(/https?:\/\/\S+/gi, '[url]').trim();
  if (/^[ -~]{1,180}$/.test(plain) && !/token|signature|credential|secret|authorization/i.test(plain)) return plain.slice(0, 160);
  return '';
}

function rejected(stage: string, status: number, payload: string) {
  const detail = failureDetail(payload);
  const retryable = status === 401 || status === 408 || status === 429 || status >= 500;
  return new StudioError(`Stanley Studio rejected ${stage} (${status})${detail ? `: ${detail}` : ''}.`, retryable);
}

async function studioSend(fetchImpl: typeof fetch, url: string, token: string, body?: unknown, method = 'POST', stage = 'the request') {
  const response = await fetchImpl(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.text();
  if (response.status === 401) throw new StudioError('Stanley Studio rejected the session.', true);
  if (!response.ok) throw rejected(stage, response.status, payload);
  if (!payload) return {};
  try {
    return asRecord(JSON.parse(payload)) ?? {};
  } catch {
    throw new StudioError('Stanley Studio returned an unreadable response.');
  }
}

async function authed(fetchImpl: typeof fetch, url: string, getToken: () => Promise<string>, body?: unknown, method = 'POST', stage = 'the request') {
  try {
    return await studioSend(fetchImpl, url, await getToken(), body, method, stage);
  } catch (error) {
    if (!(error instanceof StudioError) || !error.message.includes('session')) throw error;
    return studioSend(fetchImpl, url, await getToken(), body, method, stage);
  }
}

function headerMap(value: unknown) {
  const record = asRecord(value) ?? {};
  const headers: Record<string, string> = {};
  for (const [key, entry] of Object.entries(record)) if (typeof entry === 'string') headers[key] = entry;
  return headers;
}

async function putBytes(fetchImpl: typeof fetch, url: string, headers: Record<string, string>, bytes: Uint8Array) {
  const response = await fetchImpl(url, {
    method: 'PUT',
    headers,
    body: bytes,
    redirect: 'follow',
    signal: AbortSignal.timeout(120_000),
  });
  const payload = await response.text();
  return { ok: response.ok, status: response.status, payload };
}

function metadataOf(clip: ClipMeta) {
  return {
    mediaId: clip.mediaId,
    contentHash: clip.contentHash,
    name: clip.name,
    mediaType: 'video',
    mimeType: clip.mimeType,
    sizeBytes: clip.sizeBytes,
    lastModified: Date.now(),
  };
}

async function finalize(fetchImpl: typeof fetch, baseUrl: string, getToken: () => Promise<string>, projectId: string,
  clip: ClipMeta, leaseId: string, durable?: Durable) {
  await authed(fetchImpl, `${baseUrl}/api/projects/${projectId}/assets/${clip.mediaId}/finalize`, getToken, {
    metadata: metadataOf(clip),
    ...(durable ? { ...durable, component: 'original' } : {}),
    proxyUploaded: false,
    sidecarUploaded: false,
    leaseId,
  }, 'POST', 'finalize');
}

async function multipart(fetchImpl: typeof fetch, baseUrl: string, getToken: () => Promise<string>, projectId: string,
  clip: ClipMeta, read: (offset: number, length: number) => Promise<Uint8Array>, sourceLifecycleRevision?: number) {
  const durable: Durable = {
    durableVersion: 1,
    localRevision: 1,
    operationId: crypto.randomUUID(),
    generationId: crypto.randomUUID(),
    profileId: 'original-v1',
    contentHash: clip.contentHash,
    ...(sourceLifecycleRevision !== undefined ? { sourceLifecycleRevision } : {}),
  };
  const root = `${baseUrl}/api/projects/${projectId}/assets/${clip.mediaId}/proxy-multipart`;
  const session = await authed(fetchImpl, `${root}/initiate`, getToken, {
    metadata: metadataOf(clip),
    contentType: clip.mimeType,
    component: 'original',
    componentSizeBytes: clip.sizeBytes,
    requireVerifiedOriginal: true,
    ...durable,
  }, 'POST', 'multipart initiate');
  if (session.status === 'already-uploaded' || session.status === 'completed') return durable;
  const uploadId = text(session.uploadId);
  const partSize = session.partSizeBytes;
  if (session.status !== 'go' || !uploadId || typeof partSize !== 'number'
    || !Number.isSafeInteger(partSize) || partSize < 1 || partSize > maxPartBytes) {
    throw new StudioError('Stanley Studio did not open a multipart upload.');
  }
  const parts: { partNumber: number; etag: string }[] = [];
  const manifest: string[] = [];
  for (let offset = 0, partNumber = 1; offset < clip.sizeBytes; partNumber += 1) {
    if (partNumber > 10_000) throw new StudioError('Each clip must be 80 MB or smaller.', false);
    const length = Math.min(partSize, clip.sizeBytes - offset);
    const bytes = await read(offset, length);
    if (bytes.byteLength !== length) throw new StudioError('The clip could not be read.');
    const partSha256 = createHash('sha256').update(bytes).digest('hex');
    const partUrl = new URL(`${root}/part`);
    partUrl.searchParams.set('contentHash', clip.contentHash);
    partUrl.searchParams.set('uploadId', uploadId);
    partUrl.searchParams.set('partNumber', String(partNumber));
    partUrl.searchParams.set('component', 'original');
    partUrl.searchParams.set('partBytes', String(length));
    for (const [key, value] of Object.entries(durable)) partUrl.searchParams.set(key, String(value));
    partUrl.searchParams.set('partSha256', partSha256);
    const uploaded = await putBytes(fetchImpl, partUrl.toString(), {
      Authorization: `Bearer ${await getToken()}`,
      'Content-Type': 'application/octet-stream',
    }, bytes);
    if (!uploaded.ok) throw rejected('multipart part', uploaded.status, uploaded.payload);
    const receipt = asRecord(JSON.parse(uploaded.payload));
    const etag = text(receipt?.etag);
    if (receipt?.partNumber !== partNumber || !etag) throw new StudioError('Stanley Studio returned an unreadable part receipt.');
    parts.push({ partNumber, etag });
    manifest.push(`${partNumber}:${length}:${partSha256}`);
    offset += length;
  }
  const manifestSha256 = createHash('sha256').update(`${manifest.join('\n')}\n`).digest('hex');
  const seal = {
    metadata: metadataOf(clip),
    uploadId,
    component: 'original' as const,
    ...durable,
    sizeBytes: clip.sizeBytes,
    partCount: parts.length,
  };
  await authed(fetchImpl, `${root}/producer-seal`, getToken, { ...seal, manifestSha256 }, 'POST', 'producer seal');
  await authed(fetchImpl, `${root}/seal`, getToken, seal, 'POST', 'seal');
  await authed(fetchImpl, `${root}/complete`, getToken, {
    metadata: metadataOf(clip),
    uploadId,
    parts,
    ...durable,
    component: 'original',
    componentSizeBytes: clip.sizeBytes,
  }, 'POST', 'multipart complete');
  return durable;
}

function claimantFor(mediaId: string) {
  const chars = createHash('sha256').update(`stanconnect-claimant:${mediaId}`).digest('hex').slice(0, 32).split('');
  chars[12] = '4';
  chars[16] = '8';
  const hex = chars.join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function uploadAsset(fetchImpl: typeof fetch, baseUrl: string, getToken: () => Promise<string>,
  projectId: string, clip: ClipMeta, read: (offset: number, length: number) => Promise<Uint8Array>) {
  const initiated = await authed(fetchImpl, `${baseUrl}/api/projects/${projectId}/assets/${clip.mediaId}/initiate`, getToken, {
    metadata: metadataOf(clip),
    claimantId: claimantFor(clip.mediaId),
    requireVerifiedOriginal: true,
  }, 'POST', 'initiate');
  if (initiated.status === 'already-finalized') return;
  if (initiated.status === 'leased-elsewhere') throw new StudioError('Stanley Studio is already uploading this clip.');
  if (initiated.originalWithheld === true && initiated.alreadyUploaded !== true) {
    throw new StudioError('Stanley Studio withheld the original clip.');
  }
  const leaseId = text(initiated.leaseId);
  if (!leaseId) throw new StudioError('Stanley Studio did not lease the upload.');
  const uploadUrl = text(initiated.uploadUrl);
  const integrityMultipart = initiated.originalIntegrityVersion === 1;
  // The editor keeps one copy per content hash. A repeat of the same clip is finalized, not uploaded again.
  if (initiated.alreadyUploaded === true && !integrityMultipart) {
    await finalize(fetchImpl, baseUrl, getToken, projectId, clip, leaseId);
    return;
  }
  const needsMultipart = integrityMultipart || clip.sizeBytes > singlePutLimit || !uploadUrl;
  if (!needsMultipart && uploadUrl) {
    const bytes = await read(0, clip.sizeBytes);
    const uploaded = await putBytes(fetchImpl, uploadUrl, headerMap(initiated.uploadHeaders), bytes);
    const tooLarge = uploaded.status === 413 || /entitytoolarge/i.test(uploaded.payload);
    if (!uploaded.ok && !tooLarge) throw rejected('clip upload', uploaded.status, uploaded.payload);
    if (uploaded.ok) {
      await finalize(fetchImpl, baseUrl, getToken, projectId, clip, leaseId);
      return;
    }
  }
  const durable = await multipart(fetchImpl, baseUrl, getToken, projectId, clip, read, lifecycleRevision(initiated.sourceLifecycleRevision));
  await finalize(fetchImpl, baseUrl, getToken, projectId, clip, leaseId, durable);
}

export async function createProject(fetchImpl: typeof fetch, baseUrl: string, getToken: () => Promise<string>, name: string, prompt: string) {
  const created = await authed(fetchImpl, `${baseUrl}/api/projects`, getToken, {
    name: name.slice(0, 80),
    landingPrompt: prompt,
  });
  const projectId = text(created.projectId);
  if (!projectId) throw new StudioError('Stanley Studio did not create a project.');
  return { projectId, editorUrl: editorUrl(baseUrl, projectId) };
}

function publicReason(value: string) {
  const plain = value.replace(/[\u0000-\u001f]/g, ' ').replace(/https?:\/\/\S+/gi, '[url]').trim();
  if (!/^[ -~]{1,120}$/.test(plain) || /token|signature|credential|secret|authorization|bearer/i.test(plain)) return '';
  return plain;
}

function socketDetail(event: Event) {
  const code = 'code' in event && typeof event.code === 'number' ? event.code : 0;
  const raw = 'reason' in event && typeof event.reason === 'string' ? event.reason : '';
  const reason = publicReason(raw);
  return `Stanley Studio closed the editor socket (${code}${reason ? ` ${reason}` : ''}).`;
}

function waitForOpen(socket: WebSocket) {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let closeDetail: string | null = null;
    let errorTimer: ReturnType<typeof setTimeout> | undefined;
    const finish = (error?: StudioError) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(errorTimer);
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => finish(new StudioError('Stanley Studio did not open the editor socket.')), 15_000);
    socket.addEventListener('open', () => finish());
    socket.addEventListener('close', event => {
      closeDetail = socketDetail(event);
      finish(new StudioError(closeDetail));
    });
    socket.addEventListener('error', () => {
      errorTimer = setTimeout(() => finish(new StudioError(closeDetail ?? 'Stanley Studio refused the editor socket.')), 25);
    });
  });
}

export async function submitPrompt(fetchImpl: typeof fetch, baseUrl: string, getToken: () => Promise<string>,
  projectId: string, prompt: string, clips: { mediaId: string; name: string }[]) {
  await authed(fetchImpl, `${baseUrl}/api/projects/${projectId}/landing-prompt`, getToken, {
    prompt,
    attachedAssets: clips.map(clip => ({ mediaId: clip.mediaId, name: clip.name })),
  });
  const minted = await authed(fetchImpl, `${baseUrl}/api/projects/${encodeURIComponent(projectId)}/access-token`, getToken, undefined, 'GET', 'access token');
  const frame = chatFrame(prompt);
  const requestId = text(asRecord(JSON.parse(frame))?.id);
  const socket = new WebSocket(agentUrl(baseUrl, projectId, projectReadToken(minted)));
  await waitForOpen(socket);
  socket.send(frame);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.close();
      resolve();
    }, 5_000);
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
      if (data.error) reject(new StudioError('Stanley Studio rejected the montage prompt.'));
      else resolve();
    });
  });
}

export function looksLikeMp4(bytes: Uint8Array) {
  const head = bytes.subarray(0, 64);
  for (let index = 0; index + 4 <= head.length; index += 1) {
    if (head[index] === 0x66 && head[index + 1] === 0x74 && head[index + 2] === 0x79 && head[index + 3] === 0x70) return true;
  }
  return false;
}
