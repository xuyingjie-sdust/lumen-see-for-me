declare module 'onnxruntime-web' {
  export const env: { wasm: { wasmPaths: string; numThreads: number } };
  export class Tensor {
    constructor(type: 'float32', data: Float32Array, dims: number[]);
  }
  type OrtTensor = { data: Float32Array; dims: readonly number[] };
  type OrtSession = {
    inputNames: string[];
    outputNames: string[];
    run(feeds: Record<string, Tensor>): Promise<Record<string, OrtTensor>>;
  };
  export const InferenceSession: {
    create(url: string | ArrayBuffer, options: { executionProviders: string[] }): Promise<OrtSession>;
  };
}
