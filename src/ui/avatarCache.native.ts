import { Directory, File, Paths } from 'expo-file-system';

// Faces that have loaded once, kept on the device, so a face shows at once next time and survives its link expiring.
// The system may clear the cache folder when space is short; a face then loads from the network again.
const folder = () => new Directory(Paths.cache, 'avatars');
const fileFor = (key: string) => new File(folder(), `${key.replace(/[^a-z0-9._-]/gi, '_').slice(0, 96)}.jpg`);

const known = new Map<string, string | null>();
const saving = new Set<string>();

/** The saved copy of this face, if there is one. */
export function savedAvatar(key: string): string | null {
  if (known.has(key)) return known.get(key)!;
  let uri: string | null = null;
  try {
    const file = fileFor(key);
    uri = file.exists ? file.uri : null;
  } catch { uri = null; }
  known.set(key, uri);
  return uri;
}

/** Saves the face at `url` for next time, in the background. Once a session per face, so a changed photo comes through. */
export function saveAvatar(key: string, url: string) {
  if (saving.has(key) || !/^https?:\/\//.test(url)) return;
  saving.add(key);
  void (async () => {
    const directory = folder();
    directory.create({ intermediates: true, idempotent: true });
    const file = await File.downloadFileAsync(url, fileFor(key), { idempotent: true });
    known.set(key, file.uri);
  })().catch(() => {});
}

/** Forgets a saved copy that would not load. */
export function dropAvatar(key: string) {
  known.set(key, null);
  try { fileFor(key).delete(); } catch { /* Already gone. */ }
}
