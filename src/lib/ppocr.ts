/**
 * Second reader: PP-OCRv5 mobile in a Web Worker (src/lib/ppocr.worker.ts). About 21 MB of models, fetched only
 * after the first photo is read, then cached by the service worker. Reads dot-matrix and embossed stamps and
 * Chinese print that Tesseract misses. Any failure (worker error, crash, timeout) returns '' and the page keeps
 * the first answer; the worker is closed after a short idle time so its memory goes back to the phone.
 */
const TIMEOUT_MS = 45_000;
const IDLE_MS = 30_000;

let worker: Worker | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let nextId = 1;

function baseUrl(): string {
  const base = import.meta.env.BASE_URL;
  return new URL(base.endsWith('/') ? base : `${base}/`, window.location.href).href;
}

function closeWorker() {
  worker?.terminate();
  worker = null;
}

function getWorker(): Worker {
  if (!worker) worker = new Worker(new URL('./ppocr.worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

/** Text from the second reader, or '' when it cannot load or fails (old browser, no memory, offline before first cache). */
export function recognizeSecond(blob: Blob): Promise<string> {
  clearTimeout(idleTimer);
  return new Promise<string>((resolve) => {
    let w: Worker;
    try {
      w = getWorker();
    } catch {
      resolve('');
      return;
    }
    const id = nextId++;
    const finish = (text: string, broken: boolean) => {
      clearTimeout(timer);
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
      if (broken) closeWorker();
      else idleTimer = setTimeout(closeWorker, IDLE_MS);
      resolve(text);
    };
    const onMessage = (event: MessageEvent<{ id: number; text?: string; error?: string }>) => {
      if (event.data.id !== id) return;
      finish(event.data.text ?? '', Boolean(event.data.error));
    };
    const onError = () => finish('', true);
    const timer = setTimeout(() => finish('', true), TIMEOUT_MS);
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    w.postMessage({ id, blob, base: baseUrl() });
  });
}
