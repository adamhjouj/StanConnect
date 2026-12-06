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

// Plus Jakarta Sans, Stan's face, from the package the app loads it from (@expo-google-fonts/plus-jakarta-sans), in the
// weights the app uses: 400, 500, 600, 700, 800 and the 800 italic.
const fonts = new URL('node_modules/@expo-google-fonts/plus-jakarta-sans/', directory);
const fontsOut = new URL('public/fonts/', directory);
const weights = ['400Regular', '500Medium', '600SemiBold', '700Bold', '800ExtraBold', '800ExtraBold_Italic'];
await mkdir(fontsOut, { recursive: true });
await Promise.all([
  ...weights.map(weight => copyFile(new URL(`${weight}/PlusJakartaSans_${weight}.ttf`, fonts),
    new URL(`PlusJakartaSans_${weight}.ttf`, fontsOut))),
  copyFile(new URL('LICENSE_FONT', fonts), new URL('OFL.txt', fontsOut)),
]);
