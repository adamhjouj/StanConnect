import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { montageIdPattern, montageStages } from './studio-status.js';

const { MONTAGE_API_KEY: montageKey, ...wranglerEnv } = process.env;
const montageOrigin = new URL(process.env.MONTAGE_API_URL || 'https://montage.typefloat.com').origin;

const viewer = new URL(process.env.STANCONNECT_DEMO_VIEWER || 'https://stream.typefloat.com');
const writeKey = randomBytes(32).toString('hex');
const readKey = createHash('sha256').update(writeKey).digest('hex');
const endpoint = new URL('/api/activity', viewer);
const services = [
  ...(process.env.STANLEY_WORKERS || 'stanley-api').split(',').map(name => ({
    name: name.trim(),
    service: 'stanley',
    route: '/v1/requests',
    profile: process.env.STANLEY_WRANGLER_PROFILE || 'jaws-active',
    account: process.env.STANLEY_CLOUDFLARE_ACCOUNT_ID || '9d96121bdf76e797697e1cbb3f5c9331',
  })),
  {
    name: process.env.STUDIO_WORKER || 'studio-montage',
    service: 'studio',
    route: '/v1/montages',
    profile: process.env.STUDIO_WRANGLER_PROFILE || 'default',
    account: process.env.STUDIO_CLOUDFLARE_ACCOUNT_ID || '596e13ca52f6471d85eac10fd916bb82',
  },
];

if (services.some(({ name }) => !/^[a-z0-9_-]+$/i.test(name))) throw new Error('Set valid Wrangler Worker names.');

const children = new Set();
let stopping = false;

function stop() {
  stopping = true;
  for (const child of children) child.kill('SIGINT');
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);

function requestActivity(trace, route, service) {
  const { request, response } = trace.event ?? {};
  const url = URL.parse(request?.url);
  if (request?.method !== 'POST' || url?.pathname !== route || ![200, 202].includes(response?.status)) return null;

  const jobId = service === 'studio' && url.origin === montageOrigin
    ? trace.logs?.find(log => log.message?.[0] === 'studio_montage_accepted')?.message[1]
    : undefined;
  return { status: response.status, jobId: montageIdPattern.test(jobId ?? '') ? jobId : undefined };
}

async function publish(service, status, { jobId, stage, signal } = {}) {
  const headers = {
    Authorization: `Bearer ${writeKey}`,
    'X-Demo-Service': service,
    'X-Demo-Status': String(status),
  };
  if (jobId) headers['X-Demo-Job'] = jobId;
  if (stage) headers['X-Demo-Stage'] = stage;

  const timeout = AbortSignal.timeout(4000);
  const result = await fetch(endpoint, {
    method: 'POST', headers, signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!result.ok) throw new Error(`HTTP ${result.status}`);
}

async function followMontage(jobId, status, signal) {
  const url = new URL(`/v1/montages/${jobId}`, montageOrigin);
  const deadline = Date.now() + 45 * 60_000;
  let lastStage;
  while (!signal.aborted && Date.now() < deadline) {
    try {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${montageKey}` },
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
      });
      if (!response.ok) {
        await response.body?.cancel();
        if ([401, 403, 404].includes(response.status)) {
          console.error(`Could not read Studio progress: HTTP ${response.status}`);
          return;
        }
      } else {
        const { id, status: stage } = await response.json();
        if (id === jobId && montageStages.has(stage) && stage !== lastStage) {
          await publish('studio', status, { jobId, stage, signal });
          lastStage = stage;
          if (stage === 'ready' || stage === 'failed') return;
        }
      }
    } catch {
      // Retry transient network failures at the same cadence as the status endpoint.
    }
    await delay(5000, undefined, { signal }).catch(() => undefined);
  }
}

async function relay({ name, service, route, profile, account }) {
  const child = spawn('npx', ['--yes', '--prefer-offline', 'wrangler@4.171.0',
    'tail', name, '--method', 'POST', '--format', 'json', '--profile', profile], {
    env: { ...wranglerEnv, CLOUDFLARE_ACCOUNT_ID: account },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  children.add(child);
  let montageMonitor;
  const closed = new Promise(resolve => {
    child.once('error', resolve);
    child.once('close', resolve);
  });
  // Wrangler pretty-prints JSON even in JSON mode. A top-level closing brace is unindented.
  let entry = '';
  for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
    if (line === '{') entry = '';
    entry += line + '\n';
    if (line !== '}') continue;
    let activity;
    try {
      activity = requestActivity(JSON.parse(entry), route, service);
    } catch {
      // Request logs can contain private metadata. Never print the raw record.
    }
    entry = '';
    if (!activity || stopping) continue;

    try {
      const { status, jobId } = activity;
      await publish(service, status, { jobId });
      if (service === 'studio') {
        montageMonitor?.abort();
        if (montageKey && jobId && !stopping) {
          montageMonitor = new AbortController();
          void followMontage(jobId, status, montageMonitor.signal);
        }
      }
      console.log(`${new Date().toLocaleTimeString()}  ${name}  POST ${route}  HTTP ${status}`);
    } catch (error) {
      console.error(`Could not relay ${name}: ${error.message}`);
    }
  }
  montageMonitor?.abort();
  const code = await closed;
  children.delete(child);
  if (code instanceof Error) throw code;
  if (!stopping) console.error(`Wrangler tail for ${name} stopped (${code ?? 'signal'}).`);
}

viewer.hash = new URLSearchParams({ activity: readKey }).toString();
console.log(`API activity key: ${readKey}\nViewer: ${viewer.href}\nKeep this command running during the demo. Press Ctrl+C to stop.\n`);
if (!montageKey) console.log('Set MONTAGE_API_KEY to include Studio job stages.');
try {
  await Promise.all(services.map(relay));
  if (!stopping) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
  stop();
}
