import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wasmDir = dirname(require.resolve('onnxruntime-web'));
const out = join(root, 'public', 'ort');
mkdirSync(out, { recursive: true });
for (const name of [
  'ort-wasm-simd-threaded.wasm',
  'ort-wasm-simd-threaded.jsep.wasm',
  'ort-wasm-simd-threaded.jsep.mjs',
]) {
  copyFileSync(join(wasmDir, name), join(out, name));
  console.log('copied', `public/ort/${name}`);
}
