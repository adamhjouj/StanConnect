#!/usr/bin/env node
import { execFile, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const expoCli = join(root, 'node_modules', 'expo', 'bin', 'cli');
const require = createRequire(import.meta.url);
const exec = promisify(execFile);
const controlPort = 4319;
const controlAddress = `127.0.0.1:${controlPort}`;
const args = process.argv.slice(2);
const force = args.includes('--force');
const metroOnly = args.includes('--metro-only');
const help = args.includes('--help') || args.includes('-h');
const interactive = process.stdin.isTTY && process.stdout.isTTY;
const expoArgs = args.filter(arg => !['--force', '--metro-only', '--with-api'].includes(arg));
const metroArgs = [expoCli, 'start', ...expoArgs];

async function listenerPids(port) {
  // An empty TCP probe can crash the mprocs 0.9.6 control server.
  try {
    const { stdout } = await exec('lsof', ['-nP', '-t', `-iTCP:${port}`, '-sTCP:LISTEN'], { timeout: 2000 });
    return [...new Set(stdout.trim().split(/\s+/).map(Number).filter(Boolean))];
  } catch (error) {
    if (error.code === 1 && !error.stdout && !error.stderr) return [];
    throw new Error(`Could not inspect TCP port ${port} with lsof.`, { cause: error });
  }
}

async function ownsListener(pid, matchesCommand) {
  try {
    const [{ stdout: cwd }, { stdout: command }] = await Promise.all([
      exec('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'], { timeout: 2000 }),
      exec('ps', ['-ww', '-p', String(pid), '-o', 'command='], { timeout: 2000 }),
    ]);
    return cwd.split('\n').includes(`n${root}`) && matchesCommand(command.trim());
  } catch {
    return false;
  }
}

async function checkPort({ port, label, matchesCommand }) {
  const pids = await listenerPids(port);
  if (pids.length === 0) return pids;
  const owners = await Promise.all(pids.map(pid => ownsListener(pid, matchesCommand)));
  if (!owners.every(Boolean)) {
    throw new Error(`Port ${port} is occupied by another process (PID ${pids.join(', ')}). Free it before starting ${label}.`);
  }
  if (!force) {
    throw new Error(`${label} is already running on port ${port}. Re-run vpx _dev with --force to restart it.`);
  }
  return pids;
}

async function waitForRelease({ port, label }) {
  const deadline = Date.now() + 5000;
  while ((await listenerPids(port)).length > 0) {
    if (Date.now() >= deadline) throw new Error(`${label} did not release port ${port} after shutdown.`);
    await delay(100);
  }
}

async function stopServers(services) {
  for (const service of services) {
    for (const pid of await checkPort(service)) {
      console.log(`Stopping ${service.label} on port ${service.port} (PID ${pid}).`);
      try {
        process.kill(pid, 'SIGTERM');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
  }
  await Promise.all(services.map(waitForRelease));
}

function run(command, commandArgs) {
  return new Promise(resolve => {
    const child = spawn(command, commandArgs, { cwd: root, stdio: 'inherit' });
    const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
    const handlers = signals.map(signal => () => child.kill(signal));
    signals.forEach((signal, index) => process.on(signal, handlers[index]));
    child.on('error', error => console.error(error.message));
    child.on('close', (code, signal) => {
      signals.forEach((name, index) => process.off(name, handlers[index]));
      resolve(code ?? (signal === 'SIGINT' ? 130 : 1));
    });
  });
}

function resolveMetroPort() {
  const { values } = parseArgs({
    args: expoArgs,
    options: { port: { type: 'string', short: 'p' } },
    strict: false,
  });
  if (values.port !== undefined) {
    const port = Number(values.port);
    if (typeof values.port !== 'string' || !/^\d+$/.test(values.port) || port > 65535) {
      throw new Error('--port must be an integer from 0 to 65535.');
    }
    return port;
  }
  const { isEnabled, parseProjectEnv } = createRequire(expoCli)('@expo/env');
  const mode = expoArgs.includes('--no-dev') ? 'production' : 'development';
  const env = isEnabled() ? parseProjectEnv(root, { mode, silent: true }).env : {};
  const port = Number(process.env.RCT_METRO_PORT ?? env.RCT_METRO_PORT);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : 8081;
}

async function main() {
  if (help) {
    console.log('Usage: vpx _dev [--force] [--metro-only] [Expo start options]\n');
    console.log('  --force       Restart running StanConnect dev processes on the chosen ports.');
    console.log('  --metro-only  Start Metro in the current terminal.');
    console.log('  --clear       Clear the Metro cache.\n');
    return run(process.execPath, metroArgs);
  }
  if (!interactive && !metroOnly && args.includes('--with-api')) {
    throw new Error('--with-api requires an interactive terminal. Run bun run server separately for unattended sessions.');
  }

  const metroPort = resolveMetroPort();
  const services = metroPort ? [{
    port: metroPort,
    label: 'Metro',
    matchesCommand: command => /(?:^|[\s/])expo(?:\/bin\/cli)?\s+start(?:\s|$)/.test(command),
  }] : [];
  if (metroOnly || !interactive) {
    await stopServers(services);
    return run(process.execPath, metroArgs);
  }

  const mprocs = require('mprocs');
  const { stdout } = await exec('bun', ['--print', 'Bun.env.STANCONNECT_API_PORT || "4318"'], { cwd: root, timeout: 3000 });
  const apiPort = Number(stdout.trim());
  if (!Number.isInteger(apiPort) || apiPort < 1 || apiPort > 65535) {
    throw new Error('STANCONNECT_API_PORT must be a valid TCP port.');
  }
  if (metroPort === apiPort || metroPort === controlPort || apiPort === controlPort) {
    throw new Error(`Metro, the API, and the mprocs control server (${controlPort}) require different ports.`);
  }
  services.push({
    port: apiPort,
    label: 'API',
    matchesCommand: command => /(?:^|\/)bun\s/.test(command) && /(?:\s|\/)server\/api\.ts(?:\s|$)/.test(command),
  });

  const control = {
    port: controlPort,
    label: 'StanConnect mprocs',
    matchesCommand: command => command.startsWith(`${mprocs} --config `) && /\/stanconnect-dev-[^/]+\/mprocs\.yaml$/.test(command),
  };
  const [previousStack] = await Promise.all([checkPort(control), ...services.map(checkPort)]);
  if (previousStack.length > 0) {
    console.log('Stopping the running StanConnect mprocs session.');
    await exec(mprocs, ['--ctl', '{c: force-quit}', '--server', controlAddress], { timeout: 3000 });
    await waitForRelease(control);
  }
  await stopServers(services);

  const configDir = mkdtempSync(join(tmpdir(), 'stanconnect-dev-'));
  try {
    const configPath = join(configDir, 'mprocs.yaml');
    writeFileSync(configPath, JSON.stringify({
      server: controlAddress,
      keymap_procs: { '<C-c>': { c: 'force-quit' } },
      keymap_term: { '<C-c>': { c: 'force-quit' } },
      procs: {
        Metro: { cmd: [process.execPath, ...metroArgs], cwd: root, stop: 'SIGINT' },
        API: { cmd: ['bun', '--watch', 'server/api.ts'], cwd: root, stop: 'SIGINT' },
      },
    }));
    return await run(mprocs, ['--config', configPath]);
  } finally {
    rmSync(configDir, { recursive: true, force: true });
  }
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(`[dev] ${error.message}`);
  process.exitCode = 1;
}
