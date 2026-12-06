import { expect, test } from 'bun:test';
import { graphqlDocId, instagramCdnUrl, parseInstagramLink, shortcodeToPk, videoUrlFromPayload } from './worker/src/instagram';
import { clipSheet, montagePrompt, requestDigest } from './worker/src/prompt';
import { newWatch, storeExport, watchEdit } from './worker/src/export';
import { factsHeader } from './worker/src/resolve';
import { agentUrl, chatFrame, contentHash, looksLikeMp4, projectReadToken, storeHashed, submitPrompt, type MediaStore } from './worker/src/studio';

function bytesStream(chunks: Uint8Array[]) {
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(chunks[index]);
      index += 1;
    },
  });
}

function memoryBucket() {
  const objects = new Map<string, Uint8Array>();
  let uploads = 0;
  const bucket: MediaStore & { objects: Map<string, Uint8Array>; uploads: () => number } = {
    objects,
    uploads: () => uploads,
    async put(key, value) {
      if (!(value instanceof Uint8Array)) throw new Error('stream has no length');
      objects.set(key, value);
    },
    async delete(key) {
      for (const item of (Array.isArray(key) ? key : [key])) objects.delete(item);
    },
    async createMultipartUpload(key) {
      uploads += 1;
      const parts: Uint8Array[] = [];
      return {
        async uploadPart(partNumber, value) {
          parts[partNumber - 1] = value;
          return { partNumber, etag: String(partNumber) };
        },
        async complete() {
          const merged = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
          let offset = 0;
          for (const part of parts) {
            merged.set(part, offset);
            offset += part.byteLength;
          }
          objects.set(key, merged);
        },
        async abort() {
          objects.delete(key);
        },
      };
    },
  };
  return bucket;
}

test('instagram shortcodes become the numeric media id', () => {
  expect(shortcodeToPk('DcLA633pvGy')).toBe('3966267942548992434');
  expect(parseInstagramLink('https://www.instagram.com/reel/DcLA633pvGy/?igsh=abc')).toEqual({
    clip: { url: 'https://www.instagram.com/reel/DcLA633pvGy/', shortcode: 'DcLA633pvGy', pk: '3966267942548992434', kind: 'reel' },
  });
  expect(parseInstagramLink('https://instagram.com/parth_jairam.exe/reel/DaxaUy-v9L4')).toMatchObject({
    clip: { url: 'https://www.instagram.com/reel/DaxaUy-v9L4/', kind: 'reel' },
  });
  expect(parseInstagramLink('https://www.instagram.com/p/DauOgCip0En/')).toMatchObject({ clip: { kind: 'p' } });
  expect(parseInstagramLink('https://www.instagram.com/share/ABC123/')).toEqual({
    error: 'Use the reel or post link. Share links do not identify the video.',
  });
  expect('error' in parseInstagramLink('http://www.instagram.com/reel/DcLA633pvGy/')).toBe(true);
  expect('error' in parseInstagramLink('https://user:pass@www.instagram.com/reel/DcLA633pvGy/')).toBe(true);
  expect('error' in parseInstagramLink('https://example.com/reel/DcLA633pvGy/')).toBe(true);
});

test('video bytes are chosen from Instagram media payloads', () => {
  expect(videoUrlFromPayload({
    items: [{ video_versions: [{ url: 'https://scontent.cdninstagram.com/low.mp4', width: 480 }, { url: 'https://scontent.cdninstagram.com/high.mp4', width: 1080 }] }],
  })).toBe('https://scontent.cdninstagram.com/high.mp4');
  expect(videoUrlFromPayload({
    data: { xig_polaris_media: { if_not_gated_logged_out: { video_versions: [{ url: 'https://scontent.cdninstagram.com/v/out.mp4', width: 720 }] } } },
  })).toBe('https://scontent.cdninstagram.com/v/out.mp4');
  expect(videoUrlFromPayload('<html>login</html>')).toBeNull();
  expect(instagramCdnUrl('https://scontent.cdninstagram.com/v/clip.mp4')?.hostname).toBe('scontent.cdninstagram.com');
  expect(instagramCdnUrl('https://127.0.0.1/clip.mp4')).toBeNull();
  expect(instagramCdnUrl('http://scontent.cdninstagram.com/v/clip.mp4')).toBeNull();
  expect(graphqlDocId).toBe('27130156389949648');
});

test('the montage brief is separate from a name intro and stable for retries', async () => {
  const prompt = montagePrompt('Parth\nJairam');
  expect(prompt).toContain('Parth Jairam');
  expect(prompt.startsWith('Use 9:16 aspect ratio. Preferences: add a title card.')).toBe(true);
  expect(prompt).toContain('under 30 seconds');
  expect(prompt).toContain('Before every clip, including the last one');
  expect(prompt).toContain('Never invent stats');
  expect(prompt.toLowerCase()).not.toContain('add captions');
  expect(prompt).not.toContain('\n');
  expect(clipSheet([
    { name: 'DcLA633pvGy.mp4', postedOn: '2026-08-18', caption: 'My Introduction.', creator: 'Parth Jairam', handle: 'parth_jairam.exe', likes: 111105, comments: 941, followers: '41K', posts: '40', bio: '20 | @uoft' },
    { name: 'DaxaUy-v9L4.mp4', postedOn: '2026-07-14', handle: 'parth_jairam.exe', likes: 22744, comments: 11685, followers: '41K' },
    {},
  ])).toBe('FACT SHEET. Creator: Parth Jairam @parth_jairam.exe. 41K followers, 40 posts. '
    + 'Clip 1 (DcLA633pvGy.mp4): posted Aug 18, 2026; 111.1K likes; 941 comments. '
    + 'Clip 2 (DaxaUy-v9L4.mp4): posted Jul 14, 2026; 22.7K likes; 11.7K comments. Clip 3: no stats. '
    + 'Bio for @parth_jairam.exe: "20 | @uoft". Clip 1 caption: "My Introduction.".');
  expect(clipSheet([])).toBe('');
  expect(factsHeader(encodeURIComponent(JSON.stringify({ date: '2026-08-18', likes: 5, views: -1, followers: '41K<b>', handle: 'a b', caption: 'hi https://x.y now' })))).toEqual({ postedOn: '2026-08-18', likes: 5, caption: 'hi now' });
  expect(factsHeader('%E0%A4%A')).toEqual({});
  expect(factsHeader(null)).toEqual({});
  expect(montagePrompt(undefined, '  custom brief \n next')).toBe('custom brief next');
  expect(montagePrompt(undefined, 'x'.repeat(5000)).length).toBe(5000);
  const links = ['https://www.instagram.com/reel/DcLA633pvGy/'];
  expect(requestDigest(links, prompt, 'Parth Jairam')).toBe(requestDigest([...links], prompt, 'Parth Jairam'));
  expect(requestDigest(links, prompt, 'Parth Jairam')).not.toBe(requestDigest([...links].reverse(), prompt, null));
  expect(await contentHash([new TextEncoder().encode('hello')])).toBe('xxh3-128:5:b5e9c1ad071b3e7fc779cfaa5e523818');
  const frame = JSON.parse(chatFrame('cut it')) as { type: string; init: { body: string } };
  expect(frame.type).toBe('cf_agent_use_chat_request');
  expect(frame.init.body).toContain('cut it');
  const mp4 = new Uint8Array(16);
  mp4.set([0x66, 0x74, 0x79, 0x70], 4);
  expect(looksLikeMp4(mp4)).toBe(true);
  expect(looksLikeMp4(new Uint8Array([1, 2, 3, 4]))).toBe(false);
});

test('the editor socket uses the project read token', async () => {
  const url = new URL(agentUrl('https://studio.getstanley.ai', 'l_VyZlyb', 'read-token'));
  expect(url.protocol).toBe('wss:');
  expect(url.pathname).toBe('/agents/agent-sdk-project-agent/l_VyZlyb');
  expect(url.searchParams.get('at')).toBe('read-token');
  expect(projectReadToken({ token: 'write-token', readToken: 'read-token', expiresAt: '2099-01-01T00:00:00.000Z' })).toBe('read-token');
  expect(() => projectReadToken({ token: 'write-token' })).toThrow(/read token \(token\)/);

  const calls: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const target = String(input);
    calls.push(`${init?.method ?? 'GET'} ${new URL(target).pathname}`);
    const authorization = new Headers(init?.headers).get('authorization');
    expect(authorization).toBe('Bearer clerk-jwt');
    if (target.endsWith('/access-token')) {
      return new Response(JSON.stringify({ token: 'write-token', readToken: 'read-token', expiresAt: '2099-01-01T00:00:00.000Z' }));
    }
    return new Response('{}');
  };
  const sockets: RecordingSocket[] = [];
  const previous = globalThis.WebSocket;
  globalThis.WebSocket = class extends RecordingSocket {
    constructor(target: string) {
      super(target);
      sockets.push(this);
    }
  } as unknown as typeof WebSocket;
  try {
    await submitPrompt(fetchImpl, 'https://studio.getstanley.ai', async () => 'clerk-jwt', 'l_VyZlyb', 'cut it', []);
    expect(calls).toEqual([
      'POST /api/projects/l_VyZlyb/landing-prompt',
      'GET /api/projects/l_VyZlyb/access-token',
    ]);
    expect(sockets[0]?.url).toContain('at=read-token');
    expect(sockets[0]?.url).not.toContain('clerk-jwt');
    expect(sockets[0]?.url).not.toContain('write-token');

    globalThis.WebSocket = class {
      constructor() {
        throw new Error('socket opened');
      }
    } as unknown as typeof WebSocket;
    const missing: typeof fetch = async (input) => {
      if (String(input).endsWith('/access-token')) return new Response(JSON.stringify({ token: 'write-token' }));
      return new Response('{}');
    };
    await expect(submitPrompt(missing, 'https://studio.getstanley.ai', async () => 'clerk-jwt', 'l_VyZlyb', 'cut it', [])).rejects.toThrow(/read token \(token\)/);
  } finally {
    globalThis.WebSocket = previous;
  }
});

class RecordingSocket extends EventTarget {
  url: string;

  constructor(url: string) {
    super();
    this.url = url;
    queueMicrotask(() => this.dispatchEvent(new Event('open')));
  }

  send(frame: string) {
    const sent = JSON.parse(frame) as { id?: string };
    queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', {
      data: JSON.stringify({ type: 'cf_agent_use_chat_response', id: sent.id }),
    })));
  }

  close() {}
}

test('stored clips and exports are byte buffers R2 can accept', async () => {
  const bucket = memoryBucket();
  const hello = new TextEncoder().encode('hello');
  const stored = await storeHashed(bucket, 'jobs/a/source-0.mp4', bytesStream([hello.subarray(0, 2), hello.subarray(2)]), 'video/mp4', 80);
  expect(stored).toEqual({ size: 5, contentHash: 'xxh3-128:5:b5e9c1ad071b3e7fc779cfaa5e523818' });
  expect(bucket.objects.get('jobs/a/source-0.mp4')).toEqual(hello);
  expect(bucket.uploads()).toBe(0);

  const payload = new Uint8Array([1, 2, 3, 4, 5, 6, 7]);
  const split = await storeHashed(bucket, 'jobs/a/source-1.mp4', bytesStream([payload.subarray(0, 3), payload.subarray(3, 6), payload.subarray(6)]), 'video/mp4', 80, { partBytes: 4, minPartBytes: 4 });
  expect(split.size).toBe(payload.byteLength);
  expect(split.contentHash).toBe(await contentHash([payload]));
  expect(bucket.objects.get('jobs/a/source-1.mp4')).toEqual(payload);
  expect(bucket.uploads()).toBe(1);

  await expect(storeHashed(bucket, 'jobs/a/big.mp4', bytesStream([new Uint8Array(5)]), 'video/mp4', 4)).rejects.toThrow(/80 MB/);
  expect(bucket.objects.has('jobs/a/big.mp4')).toBe(false);

  const mp4 = new Uint8Array(16);
  mp4.set([0x66, 0x74, 0x79, 0x70], 4);
  expect(await storeExport(bucket, 'jobs/a/montage.mp4', bytesStream([mp4.subarray(0, 8), mp4.subarray(8)]))).toBe(16);
  expect(bucket.objects.get('jobs/a/montage.mp4')).toEqual(mp4);
  await expect(storeExport(bucket, 'jobs/a/nope.mp4', bytesStream([new Uint8Array([1, 2, 3, 4])]))).rejects.toThrow(/MP4/);
  expect(bucket.objects.has('jobs/a/nope.mp4')).toBe(false);
});

test('the export waits out pauses in an edit and does not mistake a finished edit for one that never started', () => {
  const second = 1_000;
  const run = (states: string[], resume: boolean) => {
    const watch = newWatch();
    // One look every five seconds, as the export loop does.
    for (const [index, state] of states.entries()) {
      const seen = watchEdit(watch, state, (index + 1) * 5 * second, resume);
      if (seen !== 'wait') return { seen, at: (index + 1) * 5 };
    }
    return { seen: 'wait', at: states.length * 5 };
  };
  const ready = (looks: number) => Array<string>(looks).fill('ready');
  // A first attempt: the editor works, pauses for 30 seconds mid-edit, works again, then goes quiet.
  expect(run([...ready(2), 'working', ...ready(6), 'working', ...ready(20)], false)).toEqual({ seen: 'settled', at: 105 });
  // A first attempt that never sees work gives up after three minutes: Studio ignored the prompt.
  expect(run(ready(60), false)).toEqual({ seen: 'not_started', at: 190 });
  // A second attempt opens on an edit that finished meanwhile. It exports instead of failing.
  expect(run(ready(60), true)).toEqual({ seen: 'settled', at: 55 });
  // A second attempt that finds the edit still running waits for it.
  expect(run([...Array<string>(30).fill('working'), ...ready(20)], true)).toEqual({ seen: 'settled', at: 205 });
  expect(run(Array<string>(40).fill('idle'), false)).toEqual({ seen: 'not_opened', at: 100 });
});
