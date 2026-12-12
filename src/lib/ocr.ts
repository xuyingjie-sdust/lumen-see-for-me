import { enqueueModel } from './modelQueue';
import { createWorker, PSM, type LoggerMessage, type Worker } from 'tesseract.js';
import type { Lang } from '../i18n';
import { joinPasses, needsSparsePass } from './ocrPasses';
import { prepareForOcr } from './ocrInput';
import { hasImplausibleStrength } from './extract';

let workerPromise: Promise<Worker> | null = null;
let onProgress: (message: LoggerMessage) => void = () => {};

function absolutePublic(path: string): string {
  const base = import.meta.env.BASE_URL;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return new URL(`${prefix}${path}`, window.location.href).href;
}

export function resetOcrWorker(): void {
  // Drop the cached worker so a retry rebuilds it (e.g. after a failed language download).
  workerPromise = null;
}

export function getOcrWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = enqueueModel(() =>
      createWorker('chi_sim+eng', 1, {
      workerPath: absolutePublic('tesseract/worker.min.js'),
      corePath: absolutePublic('tesseract'),
      langPath: absolutePublic('tessdata'),
      gzip: true,
      logger: (message) => onProgress(message),
    })
      .then(async (worker) => {
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
          preserve_interword_spaces: '1',
          user_defined_dpi: '300',
        });
        return worker;
      })
      .catch((error: unknown) => {
        workerPromise = null;
        throw error;
      }),
    );
  }
  return workerPromise;
}

export async function recognizeImage(blob: Blob, progress: (message: LoggerMessage) => void): Promise<string> {
  onProgress = progress;
  const worker = await getOcrWorker();
  const text = await readPasses(worker, blob);
  if (!hasImplausibleStrength(text)) return text;
  // "0.25克 x 24片" came back as "0.25% x 2454" on a 2000 px image. Characters that tall read worse,
  // so look again at a smaller copy and keep that read only if the strength now makes sense.
  const smaller = await prepareForOcr(blob);
  if (smaller === blob) return text;
  try {
    const again = await readPasses(worker, smaller);
    return hasImplausibleStrength(again) ? text : again;
  } catch {
    return text;
  }
}

async function readPasses(worker: Worker, blob: Blob): Promise<string> {
  const result = await worker.recognize(blob, {}, { text: true, blocks: false, hocr: false, tsv: false });
  const first = result.data.text ?? '';
  if (!needsSparsePass(first)) return first;
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const sparse = await worker.recognize(blob, {}, { text: true, blocks: false, hocr: false, tsv: false });
    return joinPasses(first, sparse.data.text ?? '');
  } catch {
    return first;
  } finally {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK }).catch(() => undefined);
  }
}

export function describeOcrProgress(message: LoggerMessage, lang: Lang): string {
  const pct = Number.isFinite(message.progress) ? `${Math.round(message.progress * 100)}%` : '';
  const status = message.status || '';
  const zh: Record<string, string> = {
    'loading tesseract core': '正在加载识别引擎',
    'initializing tesseract': '正在准备识别引擎',
    'loading language traineddata': '正在加载中文和英文语言数据',
    'initializing api': '正在启动识别',
    'recognizing text': '正在识别文字',
  };
  const en: Record<string, string> = {
    'loading tesseract core': 'Loading the recognition engine',
    'initializing tesseract': 'Preparing the recognition engine',
    'loading language traineddata': 'Loading Chinese and English language data',
    'initializing api': 'Starting recognition',
    'recognizing text': 'Reading the text',
  };
  const table = lang === 'zh' ? zh : en;
  const label = table[status] ?? (lang === 'zh' ? '正在处理' : 'Working');
  // Tesseract does not report download progress for traineddata, so 0% here means
  // "still downloading", not "stuck". Say so explicitly instead of showing a frozen bar.
  if (status === 'loading language traineddata' && !pct) {
    return lang === 'zh'
      ? '正在下载中文和英文语言数据（下载过程不显示百分比，慢网络可能要 1–2 分钟）'
      : 'Downloading Chinese and English language data (no percentage during download; slow networks may take 1–2 min)';
  }
  return pct ? `${label} ${pct}` : label;
}

export function progressValue(message: LoggerMessage): number {
  if (!Number.isFinite(message.progress)) return 0;
  return Math.max(0, Math.min(100, Math.round(message.progress * 100)));
}
