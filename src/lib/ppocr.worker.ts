/// <reference lib="webworker" />
/**
 * PP-OCRv5 mobile (det + rec, Apache-2.0) through esearch-ocr (Apache-2.0) on onnxruntime-web, in its own worker:
 * the page keeps the Tesseract answer if this worker fails, and the UI stays responsive while it reads.
 * Memory is bounded by src/lib/ppocrCore.ts (canvas ring, box cap, chunked rec).
 */
import { fitSide, readCapped, ringCanvas, type PpCore } from './ppocrCore';

type Req = { id: number; blob: Blob; base: string };
type Res = { id: number; text: string; boxes: number; kept: number } | { id: number; error: string };

let enginePromise: Promise<PpCore> | null = null;

function loadEngine(base: string): Promise<PpCore> {
  if (!enginePromise) {
    enginePromise = (async () => {
      const [ocr, ort] = await Promise.all([import('esearch-ocr'), import('onnxruntime-web')]);
      const url = (path: string) => new URL(path, base).href;
      ort.env.wasm.wasmPaths = url('ort/');
      ort.env.wasm.numThreads = 1;
      ocr.setOCREnv({ canvas: ringCanvas((w: number, h: number) => new OffscreenCanvas(w, h)) });
      const [det, rec, dict] = await Promise.all([
        fetch(url('models/ppocr/det.onnx')).then((r) => r.arrayBuffer()),
        fetch(url('models/ppocr/rec.onnx')).then((r) => r.arrayBuffer()),
        fetch(url('models/ppocr/dict.txt')).then((r) => r.text()),
      ]);
      const engine = await ocr.init({
        ort: ort as never,
        ortOption: { executionProviders: ['wasm'] },
        det: { input: det },
        rec: { input: rec, decodeDic: dict, optimize: { space: false } },
      });
      return engine as unknown as PpCore;
    })();
    enginePromise.catch(() => {
      enginePromise = null;
    });
  }
  return enginePromise;
}

async function toImageData(blob: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(blob);
  const { w, h } = fitSide(bitmap.width, bitmap.height);
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2d context');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return ctx.getImageData(0, 0, w, h);
}

self.onmessage = async (event: MessageEvent<Req>) => {
  const { id, blob, base } = event.data;
  let res: Res;
  try {
    const engine = await loadEngine(base);
    res = { id, ...(await readCapped(engine, await toImageData(blob))) };
  } catch (caught) {
    res = { id, error: caught instanceof Error ? caught.message : String(caught) };
  }
  self.postMessage(res);
};
