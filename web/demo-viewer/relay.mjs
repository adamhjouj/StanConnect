import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';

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

function requestStatus(trace, route) {
  const { request, response } = trace.event ?? {};
  if (request?.method !== 'POST' || URL.parse(request.url)?.pathname !== route) return null;
  return [200, 202].includes(response?.status) ? response.status : null;
}

async function relay({ name, service, route, profile, account }) {
  const child = spawn('npx', ['--yes', '--prefer-offline', 'wrangler@4.171.0',
    'tail', name, '--method', 'POST', '--format', 'json', '--profile', profile], {
    env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: account },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  children.add(child);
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
    let status;
    try {
      status = requestStatus(JSON.parse(entry), route);
    } catch {
      // Request logs can contain private metadata. Never print the raw record.
    }
    entry = '';
    if (!status || stopping) continue;

    try {
      const result = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${writeKey}`, 'X-Demo-Service': service, 'X-Demo-Status': String(status) },
        signal: AbortSignal.timeout(4000),
      });
      if (!result.ok) throw new Error(`HTTP ${result.status}`);
      console.log(`${new Date().toLocaleTimeString()}  ${name}  POST ${route}  HTTP ${status}`);
    } catch (error) {
      console.error(`Could not relay ${name}: ${error.message}`);
    }
  }
  const code = await closed;
  children.delete(child);
  if (code instanceof Error) throw code;
  if (!stopping) console.error(`Wrangler tail for ${name} stopped (${code ?? 'signal'}).`);
}

viewer.hash = new URLSearchParams({ activity: readKey }).toString();
console.log(`API activity key: ${readKey}\nViewer: ${viewer.href}\nKeep this command running during the demo. Press Ctrl+C to stop.\n`);
try {
  await Promise.all(services.map(relay));
  if (!stopping) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
  stop();
}
