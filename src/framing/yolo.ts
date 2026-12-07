import { decodeYoloDetections, letterbox, type YoloTensor } from './yoloDecode.js';
import type { Box } from './guidance.js';
import { enqueueModel } from '../lib/modelQueue';
import { reportDownload } from '../lib/downloadProgress';

const MODEL = 'yolov8n.onnx';
const INPUT = 640;

export type YoloRunner = {
  detect(source: HTMLCanvasElement | HTMLVideoElement, frameW: number, frameH: number): Promise<Box[]>;
};

let loading: Promise<YoloRunner | null> | null = null;

function modelUrl(): string {
  const base = import.meta.env.BASE_URL;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return new URL(`${prefix}models/${MODEL}`, window.location.href).href;
}

function wasmDir(): string {
  const base = import.meta.env.BASE_URL;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return new URL(`${prefix}ort/`, window.location.href).href;
}

export function loadYolo(): Promise<YoloRunner | null> {
  if (!loading) {
    loading = enqueueModel(() => createRunner()).catch(() => null);
  }
  return loading;
}

async function fetchModel(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error('model');
  const total = Number(response.headers.get('content-length') || 0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.byteLength;
    if (total > 0) reportDownload(got / total);
  }
  reportDownload(1);
  const buffer = new Uint8Array(got);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return buffer.buffer;
}

async function createRunner(): Promise<YoloRunner | null> {
  const ort = await import('onnxruntime-web');
  ort.env.wasm.wasmPaths = wasmDir();
  ort.env.wasm.numThreads = 1;
  const providers: Array<'webgpu' | 'wasm'> = typeof navigator !== 'undefined' && 'gpu' in navigator ? ['webgpu', 'wasm'] : ['wasm'];
  const bytes = await fetchModel(modelUrl());
  let session: Awaited<ReturnType<typeof ort.InferenceSession.create>> | null = null;
  try {
    session = await ort.InferenceSession.create(bytes, { executionProviders: providers });
  } catch {
    try {
      session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
    } catch {
      return null;
    }
  }
  const inputName = session.inputNames[0] ?? 'images';
  const outputName = session.outputNames[0] ?? 'predictions';
  const scratch = document.createElement('canvas');
  scratch.width = INPUT;
  scratch.height = INPUT;
  const ctx = scratch.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  return {
    async detect(source, frameW, frameH) {
      const fit = letterbox(frameW, frameH, INPUT);
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, INPUT, INPUT);
      ctx.drawImage(source, fit.padX, fit.padY, fit.nw, fit.nh);
      const pixels = ctx.getImageData(0, 0, INPUT, INPUT).data;
      const data = new Float32Array(3 * INPUT * INPUT);
      const plane = INPUT * INPUT;
      for (let i = 0; i < plane; i += 1) {
        data[i] = pixels[i * 4] / 255;
        data[plane + i] = pixels[i * 4 + 1] / 255;
        data[2 * plane + i] = pixels[i * 4 + 2] / 255;
      }
      const tensor = new ort.Tensor('float32', data, [1, 3, INPUT, INPUT]);
      const out = await session.run({ [inputName]: tensor });
      const result = out[outputName];
      const tensorOut: YoloTensor = { data: result.data as Float32Array, dims: result.dims };
      return decodeYoloDetections(tensorOut, fit);
    },
  };
}
