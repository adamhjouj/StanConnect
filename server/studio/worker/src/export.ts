import { looksLikeMp4, StudioError, writeStream, type MediaStore } from './studio';

const maxExportBytes = 80 * 1024 * 1024;

type ExportEnv = {
  BROWSER: BrowserRun;
  MEDIA: R2Bucket;
  CLERK_CLIENT?: string;
};

// These functions are serialized into the browser. Each one has to stand alone:
// Puppeteer sends only that function's source, so they cannot call helpers
// defined in this module. The casts exist because this file typechecks as a Worker.
type PageNode = {
  textContent?: string | null;
  click(): void;
  getAttribute(name: string): string | null;
};

type PageBlob = { size?: number; type?: string };

type PageScope = {
  URL: { createObjectURL: (object: PageBlob) => string };
  document: {
    body?: { innerText?: string };
    querySelectorAll(selector: string): Iterable<PageNode>;
  };
  location: { href: string };
  fetch(input: string, init: { method: string; mode: 'cors'; headers: Record<string, string>; body: PageBlob }): Promise<{ ok: boolean; status: number }>;
  __exportHooked?: boolean;
  __exportArmed?: boolean;
  __exportBlob?: PageBlob;
  __exportSent?: boolean;
};

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function storeExport(bucket: MediaStore, key: string, body: ReadableStream<Uint8Array>) {
  const stored = await writeStream(bucket, key, body, {
    contentType: 'video/mp4',
    maxBytes: maxExportBytes,
    tooLarge: 'The montage is larger than 80 MB.',
    inspect(head) {
      if (!looksLikeMp4(head)) throw new StudioError('Stanley Studio did not produce an MP4.', true);
    },
  });
  return stored.size;
}

export async function exportMontage(env: ExportEnv, options: {
  editorUrl: string;
  uploadUrl: string;
  exportToken: string;
  sessionToken: string;
  videoKey: string;
  resume?: boolean;
  onSettled?: () => Promise<void>;
}) {
  const existing = await env.MEDIA.head(options.videoKey);
  if (existing && existing.size > 100_000) return { key: options.videoKey, size: existing.size };
  const client = env.CLERK_CLIENT?.trim();
  if (!client && !options.sessionToken) throw new StudioError('Stanley Studio is not signed in.', false);
  const puppeteer = (await import('@cloudflare/puppeteer')).default;
  const browser = await puppeteer.launch(env.BROWSER, { keep_alive: 1_200_000 });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    const cookies = [];
    if (options.sessionToken) {
      cookies.push({
        name: '__session',
        value: options.sessionToken,
        domain: 'studio.getstanley.ai',
        path: '/',
        secure: true,
        sameSite: 'Lax' as const,
      });
    }
    if (client) {
      cookies.push({
        name: '__client',
        value: client,
        domain: '.clerk.autocut.getstanley.ai',
        path: '/',
        secure: true,
        httpOnly: true,
        sameSite: 'Lax' as const,
      });
    }
    await page.setCookie(...cookies);
    await page.evaluateOnNewDocument(installHook);
    await page.goto(options.editorUrl, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.evaluate(installHook);
    const started = Date.now();
    let sawWork = false;
    let quietSince = 0;
    let finished = false;
    while (Date.now() - started < 12 * 60_000) {
      const state = await page.evaluate(readEditor);
      if (state === 'signed_out') throw new StudioError('Stanley Studio is not signed in.', false);
      if (state === 'exported') {
        finished = true;
        break;
      }
      if (state === 'working') {
        sawWork = true;
        quietSince = 0;
      } else if (state === 'ready' && (sawWork || options.resume)) {
        quietSince ||= Date.now();
        if (Date.now() - quietSince > 20_000) {
          finished = true;
          break;
        }
      } else {
        quietSince = 0;
      }
      await sleep(5_000);
    }
    if (!finished) throw new StudioError('Stanley Studio did not finish the edit.', true);
    await options.onSettled?.();
    let clicked = false;
    for (let attempt = 0; attempt < 10 && !clicked; attempt += 1) {
      await page.evaluate(openExport);
      await sleep(1_000);
      clicked = Boolean(await page.evaluate(chooseExport));
    }
    if (!clicked) throw new StudioError('Stanley Studio did not open the export dialog.', true);
    const exportStarted = Date.now();
    let uploaded = false;
    while (Date.now() - exportStarted < 4 * 60_000) {
      const result = await page.evaluate(sendExport, options.uploadUrl, options.exportToken);
      if (result === 'uploaded') {
        uploaded = true;
        break;
      }
      if (result.startsWith('failed:')) throw new StudioError('Stanley Studio export could not be saved.', true);
      await sleep(3_000);
    }
    if (!uploaded) throw new StudioError('Stanley Studio did not finish the export.', true);
    const saved = await env.MEDIA.head(options.videoKey);
    if (!saved || saved.size < 100_000) throw new StudioError('Stanley Studio did not produce an MP4.', true);
    return { key: options.videoKey, size: saved.size };
  } finally {
    await browser.close();
  }
}

function installHook() {
  const page = globalThis as unknown as PageScope;
  if (page.__exportHooked) return;
  const target = page.URL.createObjectURL;
  page.URL.createObjectURL = function (object) {
    try {
      const type = String(object?.type || '');
      if (page.__exportArmed && object && typeof object.size === 'number' && object.size > 100_000 && type.startsWith('video/')) {
        page.__exportBlob = object;
      }
    } catch {
      // The original URL is still created below.
    }
    return target.call(page.URL, object);
  };
  page.__exportHooked = true;
}

function readEditor() {
  const page = globalThis as unknown as PageScope;
  const text = page.document.body?.innerText ?? '';
  const href = page.location.href;
  if (/auth=signup|Sign in to Stanley|Continue with Google/i.test(text) || href.includes('auth=signup')) return 'signed_out';
  for (const button of page.document.querySelectorAll('button')) {
    const label = button.textContent?.trim();
    if (label === 'Skip' || label === 'Got it' || label === 'Not now') button.click();
  }
  if (page.__exportBlob && (page.__exportBlob.size ?? 0) > 100_000) return 'exported';
  if (/Working for|Analyzing|Scanning|Uploading|Thinking|Generating|Applying script|Reviewing/i.test(text)) return 'working';
  for (const button of page.document.querySelectorAll('button')) {
    const label = (button.textContent || button.getAttribute('aria-label') || '').trim();
    if (label === 'Export') return 'ready';
  }
  return 'idle';
}

function openExport() {
  const page = globalThis as unknown as PageScope;
  for (const button of page.document.querySelectorAll('button')) {
    const label = button.textContent?.trim();
    if (label === 'Skip' || label === 'Got it' || label === 'Not now') button.click();
  }
  for (const button of page.document.querySelectorAll('button')) {
    const label = (button.textContent || button.getAttribute('aria-label') || '').trim();
    if (label === 'Export') {
      button.click();
      return;
    }
  }
}

function chooseExport() {
  const page = globalThis as unknown as PageScope;
  const click = (label: string) => {
    for (const node of page.document.querySelectorAll('button, [role="button"]')) {
      const text = (node.textContent || node.getAttribute('aria-label') || '').trim();
      if (text === label) {
        node.click();
        return true;
      }
    }
    return false;
  };
  click('1080p');
  click('High');
  page.__exportArmed = true;
  return click('Export video');
}

async function sendExport(uploadUrl: string, token: string) {
  const page = globalThis as unknown as PageScope;
  const blob = page.__exportBlob;
  if (!blob || page.__exportSent) return blob ? 'uploaded' : 'waiting';
  page.__exportSent = true;
  try {
    const response = await page.fetch(uploadUrl, {
      method: 'PUT',
      mode: 'cors',
      headers: { 'content-type': blob.type || 'video/mp4', 'x-export-token': token },
      body: blob,
    });
    if (!response.ok) {
      page.__exportSent = false;
      return `failed:${response.status}`;
    }
    return 'uploaded';
  } catch {
    page.__exportSent = false;
    return 'waiting';
  }
}
