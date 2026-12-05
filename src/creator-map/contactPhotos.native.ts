import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';

const photoName = /^[0-9a-f-]{36}\.png$/i;

function photoDirectory(userId: string) {
  return new Directory(Paths.document, 'contact-photos', userId);
}

export async function copyContactPhoto(userId: string, source?: string): Promise<string | undefined> {
  if (!source || !/^(file|content):\/\//.test(source)) return;
  const name = `${randomUUID()}.png`;
  try {
    const directory = photoDirectory(userId);
    directory.create({ intermediates: true, idempotent: true });
    await new File(source).copy(new File(directory, name));
    return name;
  } catch {
    deleteContactPhoto(userId, name);
    return undefined;
  }
}

export function contactPhotoUri(userId: string, name?: string): string | undefined {
  if (!name || !photoName.test(name)) return;
  return new File(photoDirectory(userId), name).uri;
}

export function deleteContactPhoto(userId: string, name?: string) {
  try {
    const uri = contactPhotoUri(userId, name);
    if (uri) new File(uri).delete();
  } catch { /* A missing file does not affect the saved contact. */ }
}
