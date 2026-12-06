import { copyFile, mkdir } from 'node:fs/promises';

const directory = new URL('./', import.meta.url);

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
