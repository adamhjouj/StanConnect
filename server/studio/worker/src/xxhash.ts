import xxhashModule from './xxhash128.wasm';

const maxHeap = 16 * 1024;

type HashExports = {
  memory: WebAssembly.Memory;
  Hash_GetBuffer: () => number;
  Hash_Init: () => void;
  Hash_Update: (length: number) => void;
  Hash_Final: () => void;
};

async function load(): Promise<HashExports> {
  const imported: unknown = xxhashModule;
  if (typeof imported === 'string') {
    const { readFile } = await import('node:fs/promises');
    const bytes = await readFile(imported);
    const compiled = await WebAssembly.instantiate(bytes) as WebAssembly.Instance | { instance: WebAssembly.Instance };
    const instance = 'instance' in compiled ? compiled.instance : compiled;
    return instance.exports as HashExports;
  }
  if (imported instanceof WebAssembly.Instance) return imported.exports as HashExports;
  if (imported instanceof WebAssembly.Module) return (await WebAssembly.instantiate(imported)).exports as HashExports;
  throw new Error('The xxHash module could not be loaded.');
}

function hex(bytes: Uint8Array) {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

export async function createXXHash128() {
  const wasm = await load();
  const offset = wasm.Hash_GetBuffer();
  const view = () => new Uint8Array(wasm.memory.buffer, offset, maxHeap);
  let initialized = false;
  return {
    init() {
      view().fill(0, 0, 8);
      wasm.Hash_Init();
      initialized = true;
      return this;
    },
    update(data: Uint8Array) {
      if (!initialized) throw new Error('update() called before init()');
      let read = 0;
      while (read < data.byteLength) {
        const chunk = data.subarray(read, read + maxHeap);
        read += chunk.byteLength;
        view().set(chunk);
        wasm.Hash_Update(chunk.byteLength);
      }
      return this;
    },
    digest() {
      if (!initialized) throw new Error('digest() called before init()');
      initialized = false;
      wasm.Hash_Final();
      return hex(view().slice(0, 16));
    },
  };
}
