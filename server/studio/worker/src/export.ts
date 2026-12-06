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
  disabled?: boolean;
  click(): void;
  getAttribute(name: string): string | null;
};

type PageBlob = { size?: number; type?: string };

type PageScope = {
  URL: { createObjectURL: (object: PageBlob) => string };
  document: {
    title?: string;
    body?: { innerText?: string };
    querySelectorAll(selector: string): Iterable<PageNode>;
  };
  location: { href: string };
  fetch(input: string, init: { method: string; mode: 'cors'; headers: Record<string, string>; body: PageBlob }): Promise<{ ok: boolean; status: number }>;
  __exportHooked?: boolean;
  __exportArmed?: boolean;
  __exportBlob?: PageBlob;
  __exportSent?: boolean;
  __exportFails?: number;
  __sourceSizes?: number[];
  __sawSourceBlob?: boolean;
};

/** How long the editor must sit ready with the assistant silent before the edit counts as finished. */
// Studio pauses between steps of a long edit. At 20 seconds an export once caught a half-built timeline.
const quietMs = 45_000;

export type EditWatch = { sawWork: boolean; quietSince: number; readySince: number; idleSince: number };
export const newWatch = (): EditWatch => ({ sawWork: false, quietSince: 0, readySince: 0, idleSince: 0 });

/**
 * One look at the editor. `resume` means an earlier attempt already watched this job, so the edit may have
 * finished before this page opened: a quiet, ready editor then counts as done even though no work was seen.
 * On a first attempt that same sight means Studio never acted on the prompt.
 */
export function watchEdit(watch: EditWatch, state: string, now: number, resume: boolean): 'wait' | 'settled' | 'not_started' | 'not_opened' {
  if (state === 'working') {
    Object.assign(watch, { sawWork: true, quietSince: 0, readySince: 0, idleSince: 0 });
  } else if (state === 'ready' && (watch.sawWork || resume)) {
    Object.assign(watch, { readySince: 0, idleSince: 0, quietSince: watch.quietSince || now });
    if (now - watch.quietSince > quietMs) return 'settled';
  } else if (state === 'ready') {
    Object.assign(watch, { quietSince: 0, idleSince: 0, readySince: watch.readySince || now });
    if (now - watch.readySince > 3 * 60_000) return 'not_started';
  } else {
    Object.assign(watch, { quietSince: 0, readySince: 0, idleSince: watch.idleSince || now });
    if (now - watch.idleSince > 90_000) return 'not_opened';
  }
  return 'wait';
}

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
  sourceSizes: number[];
  resume?: boolean;
  onSettled?: () => Promise<void>;
}) {
  const existing = await env.MEDIA.head(options.videoKey);
  if (existing && options.sourceSizes.includes(existing.size)) await env.MEDIA.delete(options.videoKey);
  else if (existing && existing.size > 100_000) return { key: options.videoKey, size: existing.size };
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
    await page.evaluateOnNewDocument(rememberSources, options.sourceSizes);
    await page.evaluateOnNewDocument(installHook);
    await page.goto(options.editorUrl, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.evaluate(installHook);
    await page.evaluate(rememberSources, options.sourceSizes);
    await sleep(3_000);
    await page.evaluate(openExport);
    await sleep(1_500);
    if (await page.evaluate(exportOffer) === 'locked') {
      throw new StudioError('Stanley Studio locked this export on the free plan.', false);
    }
    await page.evaluate(closeExport);
    const started = Date.now();
    const watch = newWatch();
    let finished = false;
    while (Date.now() - started < 12 * 60_000) {
      const state = await page.evaluate(readEditor);
      if (state === 'signed_out') throw new StudioError('Stanley Studio is not signed in.', false);
      const seen = state === 'exported' ? 'settled' : watchEdit(watch, state, Date.now(), Boolean(options.resume));
      if (seen === 'settled') {
        finished = true;
        break;
      }
      if (seen === 'not_started') throw new StudioError(`Stanley Studio did not start the montage (${await page.evaluate(observePage)}).`, true);
      if (seen === 'not_opened') throw new StudioError(`Stanley Studio did not open the editor (${await page.evaluate(observePage)}).`, true);
      await sleep(5_000);
    }
    if (!finished) throw new StudioError(`Stanley Studio did not finish the edit (${await page.evaluate(observePage)}).`, true);
    await options.onSettled?.();
    let clicked = false;
    let offer = 'closed';
    for (let attempt = 0; attempt < 10 && !clicked; attempt += 1) {
      await page.evaluate(openExport);
      await sleep(1_000);
      offer = await page.evaluate(chooseExport);
      if (offer === 'locked') throw new StudioError('Stanley Studio locked this export on the free plan.', false);
      clicked = offer === 'clicked';
    }
    if (!clicked) throw new StudioError(`Stanley Studio did not open the export dialog (${offer}: ${await page.evaluate(observePage)}).`, true);
    const exportStarted = Date.now();
    let uploaded = false;
    let rejected = '';
    while (Date.now() - exportStarted < 8 * 60_000) {
      const result = await page.evaluate(sendExport, options.uploadUrl, options.exportToken);
      if (result === 'uploaded') {
        uploaded = true;
        break;
      }
      // The page makes other video blobs too. One the Worker refuses is dropped and the wait goes on for the real export.
      if (result.startsWith('rejected:')) rejected = result.slice('rejected:'.length);
      await sleep(3_000);
    }
    if (!uploaded) {
      const sawSource = Boolean(await page.evaluate(sawSourceBlob));
      throw new StudioError(sawSource ? 'Stanley Studio exported an uploaded clip instead of a montage.'
        : rejected ? `Stanley Studio export could not be saved (HTTP ${rejected}).`
        : `Stanley Studio did not finish the export (${await page.evaluate(observePage)}).`, true);
    }
    const saved = await env.MEDIA.head(options.videoKey);
    if (!saved || saved.size < 100_000) throw new StudioError('Stanley Studio did not produce an MP4.', true);
    if (options.sourceSizes.includes(saved.size)) {
      await env.MEDIA.delete(options.videoKey);
      throw new StudioError('Stanley Studio exported an uploaded clip instead of a montage.', true);
    }
    return { key: options.videoKey, size: saved.size };
  } finally {
    await browser.close();
  }
}

function rememberSources(sizes: number[]) {
  const page = globalThis as unknown as PageScope;
  page.__sourceSizes = sizes;
}

function sawSourceBlob() {
  const page = globalThis as unknown as PageScope;
  return page.__sawSourceBlob === true;
}

function installHook() {
  const page = globalThis as unknown as PageScope;
  if (page.__exportHooked) return;
  const target = page.URL.createObjectURL;
  page.URL.createObjectURL = function (object) {
    try {
      const type = String(object?.type || '');
      if (page.__exportArmed && object && typeof object.size === 'number' && object.size > 100_000 && type.startsWith('video/')) {
        if (page.__sourceSizes?.includes(object.size)) {
          page.__sawSourceBlob = true;
        } else {
          page.__exportBlob = object;
        }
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
  // The assistant status is `aria-label="Assistant is working: …"`. The visible words
  // ("Working on your edit", "Cutting", "Editing") do not match a "Working for" prefix.
  for (const node of page.document.querySelectorAll('[role="status"]')) {
    const activity = node.getAttribute('aria-label') ?? '';
    if (activity.startsWith('Assistant is working')) return 'working';
  }
  if (/Working on your edit|Assistant is working|Adding captions|Designing your overlay/i.test(text)) return 'working';
  for (const button of page.document.querySelectorAll('button')) {
    const label = (button.textContent || button.getAttribute('aria-label') || '').trim();
    if (label === 'Export') return 'ready';
  }
  return 'idle';
}

function observePage() {
  const page = globalThis as unknown as PageScope;
  const title = page.document.title ?? '';
  const status = [...page.document.querySelectorAll('[role="status"]')].map(node => node.getAttribute('aria-label') ?? '').find(Boolean) ?? '';
  const text = (page.document.body?.innerText ?? '').replace(/\s+/g, ' ').trim();
  const sample = `${title} | ${status} | ${text}`.replace(/https?:\/\/\S+/gi, '[url]').replace(/[\u0000-\u001f]/g, ' ');
  if (/bearer|eyJ|sessionid|__client/i.test(sample)) return 'redacted';
  return sample.slice(0, 180);
}

function openExport() {
  const page = globalThis as unknown as PageScope;
  for (const button of page.document.querySelectorAll('button')) {
    const label = button.textContent?.trim();
    if (label === 'Skip' || label === 'Got it' || label === 'Not now') button.click();
  }
  for (const button of page.document.querySelectorAll('button')) {
    // The dialog's own start control also reads "Export". Leave it for chooseExport.
    if (button.getAttribute('data-testid') === 'export-cta') continue;
    const label = (button.textContent || button.getAttribute('aria-label') || '').trim();
    if (label === 'Export') {
      button.click();
      return;
    }
  }
}

function closeExport() {
  const page = globalThis as unknown as PageScope;
  for (const button of page.document.querySelectorAll('button')) {
    if (button.getAttribute('aria-label') === 'Close export') button.click();
  }
}

function exportOffer() {
  const page = globalThis as unknown as PageScope;
  let cta: PageNode | null = null;
  for (const node of page.document.querySelectorAll('[data-testid="export-cta"]')) {
    cta = node;
    break;
  }
  if (!cta) return 'closed';
  const aria = cta.getAttribute('aria-label') || '';
  const text = (cta.textContent || '').trim();
  if (aria === 'Upgrade to export' || text === 'Upgrade to Pro') return 'locked';
  if (cta.disabled) return 'disabled';
  return 'ready';
}

function chooseExport() {
  const page = globalThis as unknown as PageScope;
  for (const node of page.document.querySelectorAll('button, [role="option"], [role="menuitem"]')) {
    const text = (node.textContent || '').trim();
    if (text === '1080p' || text === 'High') node.click();
  }
  page.__exportArmed = true;
  let cta: PageNode | null = null;
  for (const node of page.document.querySelectorAll('[data-testid="export-cta"]')) {
    cta = node;
    break;
  }
  if (!cta) return 'closed';
  const aria = cta.getAttribute('aria-label') || '';
  const text = (cta.textContent || '').trim();
  if (aria === 'Upgrade to export' || text === 'Upgrade to Pro') return 'locked';
  if (cta.disabled) return 'disabled';
  cta.click();
  return 'clicked';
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
      // Try the same file three times in case storage hiccuped, then let go of it so a later blob can take its place.
      page.__exportFails = (page.__exportFails ?? 0) + 1;
      if (page.__exportFails < 3) return 'waiting';
      page.__exportFails = 0;
      page.__exportBlob = undefined;
      return `rejected:${response.status}`;
    }
    return 'uploaded';
  } catch {
    page.__exportSent = false;
    return 'waiting';
  }
}
