import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function copy(src, dest) {
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  console.log('copied', dest.replace(root + '/', ''));
}

const chiRoot = dirname(require.resolve('@tesseract.js-data/chi_sim/package.json'));
const engRoot = dirname(require.resolve('@tesseract.js-data/eng/package.json'));
const coreRoot = dirname(require.resolve('tesseract.js-core/package.json'));
const tessRoot = dirname(require.resolve('tesseract.js/package.json'));

copy(
  join(chiRoot, '4.0.0_best_int/chi_sim.traineddata.gz'),
  join(root, 'public/tessdata/chi_sim.traineddata.gz'),
);
copy(
  join(engRoot, '4.0.0_best_int/eng.traineddata.gz'),
  join(root, 'public/tessdata/eng.traineddata.gz'),
);
copy(join(tessRoot, 'dist/worker.min.js'), join(root, 'public/tesseract/worker.min.js'));

for (const name of [
  'tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-relaxedsimd-lstm.wasm.js',
]) {
  copy(join(coreRoot, name), join(root, 'public/tesseract', name));
}
