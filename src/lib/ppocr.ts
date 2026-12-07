import { enqueueModel } from './modelQueue';

/**
 * Second reader: PP-OCRv5 mobile (det + rec, Apache-2.0) through esearch-ocr (Apache-2.0) on
 * onnxruntime-web. About 21 MB, fetched only after the first photo is read, then cached by the
 * service worker. Reads dot-matrix and embossed stamps and Chinese print that Tesseract misses.
 */
type PpLine = { text: string };
type PpResult = { columns: { parragraphs: { src: PpLine[] }[] }[] };
type PpEngine = { ocr(image: ImageData): Promise<PpResult> };

const MAX_SIDE = 1600;
let enginePromise: Promise<PpEngine | null> | null = null;

function publicUrl(path: string): string {
  const base = import.meta.env.BASE_URL;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return new URL(`${prefix}${path}`, window.location.href).href;
}

export function ppText(result: PpResult): string {
  return result.columns.flatMap((column) => column.parragraphs.flatMap((paragraph) => paragraph.src.map((line) => line.text))).join('\n');
}

function loadEngine(): Promise<PpEngine | null> {
  if (!enginePromise) {
    enginePromise = enqueueModel(async () => {
      const [ocr, ort] = await Promise.all([import('esearch-ocr'), import('onnxruntime-web')]);
      ort.env.wasm.wasmPaths = publicUrl('ort/');
      ort.env.wasm.numThreads = 1;
      const [det, rec, dict] = await Promise.all([
        fetch(publicUrl('models/ppocr/det.onnx')).then((r) => r.arrayBuffer()),
        fetch(publicUrl('models/ppocr/rec.onnx')).then((r) => r.arrayBuffer()),
        fetch(publicUrl('models/ppocr/dict.txt')).then((r) => r.text()),
      ]);
      const engine = await ocr.init({
        ort: ort as never,
        ortOption: { executionProviders: ['wasm'] },
        det: { input: det },
        rec: { input: rec, decodeDic: dict, optimize: { space: false } },
      });
      return engine as unknown as PpEngine;
    }).catch(() => {
      enginePromise = null;
      return null;
    });
  }
  return enginePromise;
}

async function toImageData(blob: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2d context');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return ctx.getImageData(0, 0, w, h);
}

/** Text from the second reader, or '' when it cannot load (old browser, no memory, offline before first cache). */
export async function recognizeSecond(blob: Blob): Promise<string> {
  try {
    const engine = await loadEngine();
    if (!engine) return '';
    return ppText(await engine.ocr(await toImageData(blob)));
  } catch {
    return '';
  }
}
