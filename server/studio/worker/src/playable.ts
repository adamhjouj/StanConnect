/**
 * Where the iOS-playable copy of an exported montage is kept: `jobs/<id>/montage.mp4` → `jobs/<id>/montage-ios.mp4`.
 * Studio exports Opus audio with the index at the end, which iOS won't play. The copy has the same video stream, AAC
 * audio and the index first.
 */
export function playableKey(key: string) {
  return key.replace(/\.mp4$/, '-ios.mp4');
}
