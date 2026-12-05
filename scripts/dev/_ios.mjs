#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

function main() {
  const { values: { device, help } } = parseArgs({
    options: {
      device: { type: 'string', short: 'd' },
      help: { type: 'boolean', short: 'h' },
    },
  });

  if (help) {
    console.log('Usage: vpx _ios [--device <name or UDID>]\n\nBuild and install StanConnect on a connected iPhone or iPad. Use vpx _dev for Metro.');
    return;
  }
  if (process.platform !== 'darwin') {
    throw new Error('Building for an iOS device requires macOS with Xcode.');
  }

  const devices = JSON.parse(execFileSync('xcrun', ['xcdevice', 'list', '--timeout', '5'], { encoding: 'utf8' }))
    .filter(({ available, simulator, platform }) => available && !simulator && platform === 'com.apple.platform.iphoneos');
  if (!devices.length) {
    throw new Error('No available iPhone or iPad. Connect and unlock the device, trust this Mac, and enable Developer Mode.');
  }

  const selector = device?.toLowerCase();
  const matches = selector === undefined ? devices : devices.filter(({ name, identifier }) =>
    [name.toLowerCase(), identifier.toLowerCase()].includes(selector),
  );
  if (matches.length !== 1) {
    const reason = matches.length ? 'Multiple iOS devices match.' : `No available iOS device matches "${device}".`;
    const choices = devices.map(({ name, identifier }) => `  ${name} (${identifier})`).join('\n');
    throw new Error(`${reason} Select one with --device <name or UDID>:\n${choices}`);
  }

  process.chdir(fileURLToPath(new URL('../..', import.meta.url)));
  const expoCli = fileURLToPath(new URL('../../node_modules/expo/bin/cli', import.meta.url));
  // Expo run:ios only applies config plugins when the native project is missing.
  execFileSync(process.execPath, [expoCli, 'prebuild', '--platform', 'ios', '--no-clean', '--no-install'], {
    stdio: 'inherit',
  });
  process.execve(process.execPath, [
    process.execPath, expoCli, 'run:ios', '--device', matches[0].identifier, '--no-bundler',
  ]);
}

try {
  main();
} catch (error) {
  console.error(`[ios] ${error.message}`);
  process.exitCode = 1;
}
