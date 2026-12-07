type LoadProgress = { status?: string; progress?: number; file?: string };
type Tf = typeof import('@huggingface/transformers');
type Device = 'webgpu' | 'wasm';

function progress(onStatus: (text: string) => void) {
  return (update: LoadProgress) => {
    const pct = typeof update.progress === 'number' ? ` ${Math.round(update.progress)}%` : '';
    onStatus(`${update.status ?? ''}${update.file ? ` ${update.file}` : ''}${pct}`.trim());
  };
}

async function florence(tf: Tf, blob: Blob, device: Device, onStatus: (text: string) => void): Promise<string> {
  const id = 'onnx-community/Florence-2-base';
  const model = await tf.Florence2ForConditionalGeneration.from_pretrained(id, {
    device,
    progress_callback: progress(onStatus),
  });
  const processor = (await tf.AutoProcessor.from_pretrained(id, { progress_callback: progress(onStatus) })) as unknown as {
    (image: unknown): Promise<Record<string, unknown>>;
    construct_prompts: (task: string) => string;
    tokenizer: {
      (prompts: string): Record<string, unknown>;
      batch_decode: (ids: unknown, opts: { skip_special_tokens: boolean }) => string[];
    };
  };
  const image = await tf.RawImage.fromBlob(blob);
  const vision = await processor(image);
  const text = processor.tokenizer(processor.construct_prompts('<CAPTION>'));
  const ids = await model.generate({ ...text, ...vision, max_new_tokens: 48 });
  const line = processor.tokenizer.batch_decode(ids, { skip_special_tokens: true })[0]?.trim() ?? '';
  if (!line) throw new Error('empty');
  return line;
}

async function smol(tf: Tf, blob: Blob, device: Device, onStatus: (text: string) => void): Promise<string> {
  const id = 'HuggingFaceTB/SmolVLM-256M-Instruct';
  const model = await tf.SmolVLMForConditionalGeneration.from_pretrained(id, {
    device,
    progress_callback: progress(onStatus),
  });
  const processor = (await tf.AutoProcessor.from_pretrained(id, { progress_callback: progress(onStatus) })) as unknown as {
    apply_chat_template: (messages: unknown, opts: { add_generation_prompt: boolean }) => string;
    (image: unknown, prompt: string, opts: { add_special_tokens: boolean }): Promise<{ input_ids: { dims: number[] }; [key: string]: unknown }>;
    batch_decode: (ids: unknown, opts: { skip_special_tokens: boolean }) => string[];
  };
  const image = await tf.RawImage.fromBlob(blob);
  const prompt = processor.apply_chat_template(
    [{ role: 'user', content: [{ type: 'image' }, { type: 'text', text: 'Caption.' }] }],
    { add_generation_prompt: true },
  );
  const inputs = await processor(image, prompt, { add_special_tokens: false });
  const generated = await model.generate({ ...inputs, max_new_tokens: 48 });
  const line = processor.batch_decode(generated, { skip_special_tokens: true })[0]?.trim() ?? '';
  if (!line) throw new Error('empty');
  return line;
}

async function vit(tf: Tf, blob: Blob, device: Device, onStatus: (text: string) => void): Promise<string> {
  const pipe = await tf.pipeline('image-to-text', 'Xenova/vit-gpt2-image-captioning', {
    device,
    progress_callback: progress(onStatus),
  });
  const image = await tf.RawImage.fromBlob(blob);
  const output = await pipe(image);
  const line = output[0]?.generated_text?.trim() ?? '';
  if (!line) throw new Error('empty');
  return line;
}

export async function describeScene(blob: Blob, onStatus: (text: string) => void): Promise<string> {
  const tf = await import('@huggingface/transformers');
  tf.env.allowLocalModels = false;
  tf.env.useBrowserCache = true;
  const device: Device = typeof navigator !== 'undefined' && 'gpu' in navigator ? 'webgpu' : 'wasm';
  const attempts = [florence, smol, vit];
  let last = 'scene model failed';
  for (const attempt of attempts) {
    try {
      return await attempt(tf, blob, device, onStatus);
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      if (device === 'webgpu') {
        try {
          return await attempt(tf, blob, 'wasm', onStatus);
        } catch (wasmError) {
          last = wasmError instanceof Error ? wasmError.message : String(wasmError);
        }
      }
    }
  }
  throw new Error(last);
}
