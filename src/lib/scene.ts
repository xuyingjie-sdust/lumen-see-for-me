type CaptionFn = (image: unknown) => Promise<Array<{ generated_text?: string }>>;

type LoadProgress = { status?: string; progress?: number; file?: string };

let captioner: CaptionFn | null = null;

export function sceneModelReady(): boolean {
  return captioner !== null;
}

export async function describeScene(blob: Blob, onStatus: (text: string) => void): Promise<string> {
  const transformers = await import('@huggingface/transformers');
  transformers.env.allowLocalModels = false;
  transformers.env.useBrowserCache = true;

  if (!captioner) {
    const progress_callback = (update: LoadProgress) => {
      const pct = typeof update.progress === 'number' ? ` ${Math.round(update.progress)}%` : '';
      const file = update.file ? ` ${update.file}` : '';
      onStatus(`${update.status ?? 'loading'}${file}${pct}`);
    };
    const preferGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
    const load = (device: 'webgpu' | 'wasm') =>
      transformers.pipeline('image-to-text', 'Xenova/vit-gpt2-image-captioning', {
        device,
        progress_callback,
      });
    try {
      captioner = (await load(preferGpu ? 'webgpu' : 'wasm')) as unknown as CaptionFn;
    } catch (error) {
      if (!preferGpu) throw error;
      onStatus('WebGPU failed, trying WASM');
      captioner = (await load('wasm')) as unknown as CaptionFn;
    }
  }

  const image = await transformers.RawImage.fromBlob(blob);
  const output = await captioner(image);
  const text = output?.[0]?.generated_text?.trim() ?? '';
  if (!text) throw new Error('empty caption');
  return text;
}
