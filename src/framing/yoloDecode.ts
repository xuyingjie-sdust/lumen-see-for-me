import type { Box } from './guidance.js';
import { computeGuidance, type Guidance } from './guidance.js';

/** COCO ids for things a person usually holds up to the camera. */
export const HELD_CLASS_IDS = new Set([
  39, 40, 41, 42, 43, 44, 45, 63, 64, 65, 66, 67, 73, 74, 75, 76, 79,
]);

export type YoloTensor = { data: Float32Array; dims: readonly number[] };

export type Letterbox = { scale: number; padX: number; padY: number };

export function letterbox(srcW: number, srcH: number, dst: number): Letterbox & { nw: number; nh: number } {
  const scale = Math.min(dst / srcW, dst / srcH);
  const nw = Math.round(srcW * scale);
  const nh = Math.round(srcH * scale);
  return { scale, nw, nh, padX: Math.floor((dst - nw) / 2), padY: Math.floor((dst - nh) / 2) };
}

function read(data: Float32Array, dims: readonly number[], channel: number, anchor: number, anchors: number): number {
  if (dims[1] === 84) return data[channel * anchors + anchor];
  return data[anchor * 84 + channel];
}

type Det = Box & { cls: number };

function iou(a: Box, b: Box): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union <= 0 ? 0 : inter / union;
}

function nms(dets: Det[], iouMax: number): Det[] {
  const kept: Det[] = [];
  const sorted = [...dets].sort((a, b) => b.conf - a.conf);
  for (const det of sorted) {
    if (kept.some((item) => iou(item, det) > iouMax)) continue;
    kept.push(det);
    if (kept.length >= 8) break;
  }
  return kept;
}

/** Decode a YOLOv8 head ([1,84,N] or [1,N,84]) into frame-space boxes. Scores are already probabilities. */
export function decodeYoloDetections(
  tensor: YoloTensor,
  map: Letterbox,
  options?: { conf?: number; iou?: number },
): Box[] {
  const { data, dims } = tensor;
  if (dims.length < 3) return [];
  const anchors = dims[1] === 84 ? dims[2] : dims[1];
  if (!anchors || anchors < 1) return [];
  const confMin = options?.conf ?? 0.35;
  const found: Det[] = [];
  for (let i = 0; i < anchors; i += 1) {
    let best = 0;
    let cls = 0;
    for (let c = 0; c < 80; c += 1) {
      const score = read(data, dims, 4 + c, i, anchors);
      if (score > best) {
        best = score;
        cls = c;
      }
    }
    if (best < confMin) continue;
    const cx = read(data, dims, 0, i, anchors);
    const cy = read(data, dims, 1, i, anchors);
    const bw = read(data, dims, 2, i, anchors);
    const bh = read(data, dims, 3, i, anchors);
    const x = (cx - bw / 2 - map.padX) / map.scale;
    const y = (cy - bh / 2 - map.padY) / map.scale;
    const w = bw / map.scale;
    const h = bh / map.scale;
    if (w < 2 || h < 2) continue;
    found.push({ x, y, w, h, conf: best, cls });
  }
  const held = found.filter((det) => HELD_CLASS_IDS.has(det.cls));
  const pool = held.length ? held : found;
  return nms(pool, options?.iou ?? 0.45).map(({ x, y, w, h, conf }) => ({ x, y, w, h, conf }));
}

export type StagePick = { stage: 1 | 2; guidance: Guidance };

/**
 * Coarse object boxes until the held thing fills the frame.
 * Then text boxes. If the locator produced nothing, text boxes only.
 */
export function stageGuidance(objectBoxes: Box[] | null, textBoxes: Box[], frameW: number, frameH: number): StagePick {
  if (objectBoxes && objectBoxes.length > 0) {
    const coarse = computeGuidance(objectBoxes, frameW, frameH);
    if (coarse.direction !== 'none' && coarse.distance !== 'ok') return { stage: 1, guidance: coarse };
    if (coarse.direction !== 'none') {
      const text = computeGuidance(textBoxes, frameW, frameH);
      if (text.direction === 'none') return { stage: 1, guidance: coarse };
      return { stage: 2, guidance: text };
    }
  }
  return { stage: 2, guidance: computeGuidance(textBoxes, frameW, frameH) };
}
