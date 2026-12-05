import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

type Manifest = { generation: string; count: number };
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

async function readManifest(key: string): Promise<Manifest | null> {
  const value = await SecureStore.getItemAsync(key, options);
  if (!value) return null;
  try {
    const manifest = JSON.parse(value) as Manifest;
    return typeof manifest.generation === 'string' && /^[\w-]+$/.test(manifest.generation)
      && Number.isInteger(manifest.count) && manifest.count > 0 && manifest.count <= 100
      ? manifest : null;
  } catch {
    return null;
  }
}

const chunkKey = (key: string, generation: string, index: number) => `${key}.${generation}.${index}`;

async function removeChunks(key: string, manifest: Manifest | null) {
  if (!manifest) return;
  await Promise.allSettled(Array.from({ length: manifest.count }, (_, index) =>
    SecureStore.deleteItemAsync(chunkKey(key, manifest.generation, index), options)));
}

export const secureSessionStorage = {
  async getItem(key: string) {
    const manifest = await readManifest(key);
    if (!manifest) return null;
    const chunks = await Promise.all(Array.from({ length: manifest.count }, (_, index) =>
      SecureStore.getItemAsync(chunkKey(key, manifest.generation, index), options)));
    return chunks.includes(null) ? null : chunks.join('');
  },

  async setItem(key: string, value: string) {
    const previous = await readManifest(key);
    const chunks = value.match(/[\s\S]{1,400}/gu) ?? [''];
    if (chunks.length > 100) throw new Error('The authentication session is too large to store.');
    const manifest = { generation: randomUUID(), count: chunks.length };
    const writes = await Promise.allSettled(chunks.map((chunk, index) =>
      SecureStore.setItemAsync(chunkKey(key, manifest.generation, index), chunk, options)));
    try {
      const failure = writes.find((write) => write.status === 'rejected');
      if (failure) throw failure.reason;
      await SecureStore.setItemAsync(key, JSON.stringify(manifest), options);
    } catch (error) {
      await removeChunks(key, manifest);
      throw error;
    }
    await removeChunks(key, previous);
  },

  async removeItem(key: string) {
    const previous = await readManifest(key);
    await SecureStore.deleteItemAsync(key, options);
    await removeChunks(key, previous);
  },
};
