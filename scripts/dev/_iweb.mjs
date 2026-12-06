#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('../../', import.meta.url)).replace(/\/$/, '');
const expo = fileURLToPath(new URL('../../node_modules/expo/bin/cli', import.meta.url));

function run(command, ...args) {
  try {
    return execFileSync(command, args, { cwd: root, encoding: 'utf8', timeout: 10_000 });
  } catch (error) {
    const detail = error.stderr?.trim() || error.message;
    throw new Error(`${command}: ${detail}`);
  }
}

function port(value, label) {
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
    throw new Error(`${label} must be a port from 1 to 65535.`);
  }
  return Number(value);
}

function localPort(proxy, path) {
  const url = URL.parse(proxy ?? '');
  if (url?.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname) ||
    url.pathname !== path || url.search || url.hash || url.username || url.password) return undefined;
  return Number(url.port || 80);
}

async function probe(url, options) {
  return fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(2_000) }).catch(() => null);
}

async function waitFor(check, label, signal) {
  const deadline = Date.now() + 45_000;
  do {
    signal.throwIfAborted();
    if (await check()) return;
    await delay(250, undefined, { signal });
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${label}.`);
}

async function metroReady(base) {
  const response = await probe(`${base}/status`);
  if (!response?.ok || await response.text() !== 'packager-status:running') return false;
  const project = response.headers.get('X-React-Native-Project-Root');
  if (project !== root) throw new Error(`Metro at ${base} belongs to ${project || 'another project'}. Use a free --metro-port and --port.`);
  return true;
}

async function main() {
  const { values } = parseArgs({ options: {
    help: { type: 'boolean', short: 'h' },
    port: { type: 'string', short: 'p', default: '10000' },
    'metro-port': { type: 'string' },
  } });
  if (values.help) {
    console.log('Usage: vpx _iweb [--port <HTTPS port>] [--metro-port <Metro port>]\n\nOpen local Expo Web on your iPhone through Tailscale. The default HTTPS port is 10000.');
    return;
  }

  const status = JSON.parse(run('tailscale', 'status', '--json'));
  const host = status.Self?.DNSName?.replace(/\.$/, '');
  if (status.BackendState !== 'Running' || !host) throw new Error('Connect this Mac to Tailscale first.');
  const httpsPort = port(values.port, '--port');
  const authority = `${host}:${httpsPort}`;
  const origin = new URL(`https://${authority}`).origin;
  const readServe = () => JSON.parse(run('tailscale', 'serve', 'status', '--json'));
  const state = readServe();
  if (state.AllowFunnel?.[authority]) throw new Error(`Port ${httpsPort} uses Tailscale Funnel. Choose a private --port.`);
  if ((state.TCP?.[httpsPort] && !state.Web?.[authority]) ||
    Object.values(state.Foreground ?? {}).some(session => session.TCP?.[httpsPort])) {
    throw new Error(`Another Tailscale session uses port ${httpsPort}. Choose another --port.`);
  }
  const current = state.Web?.[authority]?.Handlers ?? {};
  const [supabaseUrl, apiPortSetting, allowed, callbackUrl] = JSON.parse(run('bun', '--print',
    'JSON.stringify([Bun.env.EXPO_PUBLIC_SUPABASE_URL, Bun.env.STANCONNECT_API_PORT || "4318", Bun.env.STANCONNECT_ALLOWED_ORIGINS, Bun.env.INSTAGRAM_REDIRECT_URI])'));
  const supabasePort = localPort(supabaseUrl, '/');
  if (!supabasePort) throw new Error('Set EXPO_PUBLIC_SUPABASE_URL to your local Supabase HTTP origin in .env.local.');
  const metroPort = values['metro-port'] === undefined ? localPort(current['/']?.Proxy, '/') ?? 8084
    : port(values['metro-port'], '--metro-port');
  const callback = URL.parse(callbackUrl ?? '');
  const callbackProxy = callback?.hostname === host && callback.pathname === '/api/instagram/callback'
    ? state.Web?.[`${host}:${callback.port || 443}`]?.Handlers?.[callback.pathname]?.Proxy : undefined;
  const callbackPort = process.env.STANCONNECT_API_PORT ? undefined : localPort(callbackProxy, '/api/instagram/callback');
  const apiPort = localPort(current['/api']?.Proxy, '/api') ?? callbackPort ?? port(apiPortSetting, 'STANCONNECT_API_PORT');
  if (new Set([metroPort, apiPort, supabasePort]).size !== 3) throw new Error('Metro, Bun and Supabase need separate ports.');
  const metro = `http://127.0.0.1:${metroPort}`;
  const api = `http://127.0.0.1:${apiPort}`;
  const supabase = `http://127.0.0.1:${supabasePort}`;
  const routes = { '/': metro, '/api': `${api}/api`, '/auth/v1': `${supabase}/auth/v1` };
  for (const [path, handler] of Object.entries(current)) {
    if (handler.Proxy !== routes[path]) throw new Error(`A different service uses ${origin}${path}. Choose another --port.`);
  }

  const controller = new AbortController();
  const { signal } = controller;
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  const children = [];
  const added = [];
  let childFailure;
  function fail(error) {
    if (signal.aborted) return;
    childFailure = error;
    stop();
  }
  function start(label, command, args, env) {
    // Expo's interactive shortcuts would compete with this command's QR code and lifecycle.
    const child = spawn(command, args, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
    child.stdout.pipe(process.stdout, { end: false });
    children.push(child);
    child.once('error', fail);
    child.once('exit', (code) => fail(new Error(`${label} stopped (exit ${code ?? 'signal'}).`)));
  }

  try {
    if (!(await probe(`${supabase}/auth/v1/health`))?.ok) throw new Error('Start local Supabase with supabase --workdir web start.');
    if (!(await metroReady(metro))) start('Metro', process.execPath, [expo, 'start', '--port', String(metroPort)], {
      EXPO_PUBLIC_STANCONNECT_API_URL: api, EXPO_PUBLIC_STANCONNECT_DEV_WEB_ORIGIN: origin,
    });
    if (!(await probe(`${api}/health`))?.ok) start('Bun API', 'bun', ['--watch', 'server/api.ts'], {
      STANCONNECT_API_HOST: '127.0.0.1', STANCONNECT_API_PORT: String(apiPort),
      STANCONNECT_ALLOWED_ORIGINS: [allowed, origin].filter(Boolean).join(','),
    });
    await Promise.all([
      waitFor(() => metroReady(metro), 'Metro', signal),
      waitFor(async () => (await probe(`${api}/health`))?.ok, 'the Bun API', signal),
    ]);
    const allow = await probe(`${api}/api/instagram/start`, { method: 'OPTIONS', headers: {
      Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type',
    } });
    if (allow?.headers.get('Access-Control-Allow-Origin') !== origin) {
      throw new Error(`The running Bun API on port ${apiPort} must allow ${origin} in STANCONNECT_ALLOWED_ORIGINS. Restart it with that origin or stop it and rerun _iweb.`);
    }
    for (const [path, proxy] of Object.entries(routes)) {
      if (current[path]) continue;
      run('tailscale', 'serve', '--bg', `--https=${httpsPort}`, `--set-path=${path}`, proxy);
      added.push(path);
    }
    await waitFor(() => metroReady(origin), 'the private HTTPS preview', signal);
    if (!(await probe(`${origin}/auth/v1/health`))?.ok) throw new Error('The private HTTPS preview could not reach local Supabase.');
    const requireExpo = createRequire(expo);
    requireExpo('@expo/cli/build/src/utils/qr.js').printQRCode(origin).print();
    console.log(`\nOpen in Safari with Tailscale connected, or scan with your iPhone camera.\n${origin}\n`);
    if (children.length || added.length) {
      console.log('Keep this terminal open for the preview. Press Ctrl+C to stop the services started here.');
      if (!signal.aborted) await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
    }
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    if (added.length) {
      try {
        const active = readServe();
        if (!active.AllowFunnel?.[authority]) {
          for (const path of added.reverse()) {
            if (active.Web?.[authority]?.Handlers?.[path]?.Proxy === routes[path]) {
              run('tailscale', 'serve', `--https=${httpsPort}`, `--set-path=${path}`, 'off');
            }
          }
        }
      } catch (error) { console.error(`[iweb] ${error.message}`); }
    }
    for (const child of children) child.kill();
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
  if (childFailure) throw childFailure;
}

try {
  await main();
} catch (error) {
  console.error(`[iweb] ${error.message}`);
  process.exitCode = 1;
}
