import { copyFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

const directory = new URL('./', import.meta.url);
const out = new URL('public/beeper/', directory);
await build({
  absWorkingDir: Bun.fileURLToPath(directory),
  entryPoints: ['beeper.js'],
  outdir: Bun.fileURLToPath(out),
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: ['es2022'],
  legalComments: 'linked',
  minify: true,
  logLevel: 'info',
});

const vendor = new URL('node_modules/@matrix-org/matrix-sdk-crypto-wasm/', directory);
const wasm = 'pkg/matrix_sdk_crypto_wasm_bg.wasm';
await mkdir(new URL('pkg/', out), { recursive: true });
await Promise.all([
  copyFile(new URL(wasm, vendor), new URL(wasm, out)),
  copyFile(new URL('LICENSE', vendor), new URL('matrix-sdk-crypto-wasm-LICENSE.txt', out)),
]);
