/**
 * PP-OCR pipeline shared by the app worker (src/lib/ppocr.worker.ts) and the eval runner, so both read the same way.
 *
 * esearch-ocr's det step crops every box through a fresh canvas the size of the whole photo, so memory grew with
 * photo area × box count (a dense ingredient panel: 362 boxes, > 5 GB). Fixes:
 * - a ring of three reused canvases (every esearch canvas use is synchronous, at most two are live at once);
 * - drop boxes shorter than MIN_BOX_PX, keep the MAX_BOXES largest, recognise them in chunks of REC_CHUNK;
 * - order lines ourselves: rows by vertical centre, then left to right.
 */
export const PP_LIMITS = { maxSide: 1280, maxBoxes: 80, minBoxPx: 8, recChunk: 8 } as const;

type Pt = [number, number];
type Box = [Pt, Pt, Pt, Pt];
export type DetBox = { box: Box; img: unknown; style: unknown };
export type RecLine = { text: string; mean: number; box: Box };
export type PpCore = { det(image: ImageData): Promise<DetBox[]>; rec(boxes: DetBox[]): Promise<RecLine[]> };

type Resizable = { width: number; height: number };

/** Canvas factory for esearch-ocr's setOCREnv that recycles three canvases instead of allocating one per crop. */
export function ringCanvas<C extends Resizable>(make: (w: number, h: number) => C, slots = 3): (w: number, h: number) => C {
  const ring: C[] = [];
  let next = 0;
  return (w, h) => {
    const i = next;
    next = (next + 1) % slots;
    if (!ring[i]) ring[i] = make(w, h);
    else {
      // assigning the size clears the bitmap, even when the size is unchanged
      ring[i].width = w;
      ring[i].height = h;
    }
    return ring[i];
  };
}

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const boxSize = (b: Box) => ({ w: dist(b[0], b[1]), h: dist(b[0], b[3]) });

/** Boxes worth reading: not tiny, at most `max`, largest first. */
export function capBoxes<T extends { box: Box }>(boxes: T[], max: number = PP_LIMITS.maxBoxes, minPx: number = PP_LIMITS.minBoxPx): T[] {
  return boxes
    .map((b) => ({ b, ...boxSize(b.box) }))
    .filter(({ w, h }) => Math.min(w, h) >= minPx)
    .sort((x, y) => y.w * y.h - x.w * x.h)
    .slice(0, max)
    .map(({ b }) => b);
}

/** Reading order: group lines into rows by vertical centre (half a line height), rows top to bottom, each left to right. */
export function orderLines(lines: RecLine[]): string {
  const items = lines
    .filter((l) => l.text.trim())
    .map((l) => {
      const ys = l.box.map((p) => p[1]);
      const xs = l.box.map((p) => p[0]);
      return { text: l.text.trim(), cy: (Math.min(...ys) + Math.max(...ys)) / 2, h: Math.max(...ys) - Math.min(...ys), x: Math.min(...xs) };
    })
    .sort((a, b) => a.cy - b.cy);
  const rows: (typeof items)[] = [];
  for (const item of items) {
    const row = rows.at(-1);
    const anchor = row?.[0];
    if (row && anchor && Math.abs(item.cy - anchor.cy) <= Math.max(4, Math.min(item.h, anchor.h) / 2)) row.push(item);
    else rows.push([item]);
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x).map((i) => i.text).join(' ')).join('\n');
}

export type PpRead = { text: string; boxes: number; kept: number };

/** det → cap → rec in chunks → ordered text. `image` should already be scaled to PP_LIMITS.maxSide. */
export async function readCapped(engine: PpCore, image: ImageData): Promise<PpRead> {
  const found = await engine.det(image);
  const kept = capBoxes(found);
  const lines: RecLine[] = [];
  for (let i = 0; i < kept.length; i += PP_LIMITS.recChunk) lines.push(...(await engine.rec(kept.slice(i, i + PP_LIMITS.recChunk))));
  return { text: orderLines(lines), boxes: found.length, kept: kept.length };
}

/** Scale so the longer side is at most maxSide. */
export function fitSide(w: number, h: number, maxSide: number = PP_LIMITS.maxSide): { w: number; h: number } {
  const s = Math.min(1, maxSide / Math.max(w, h));
  return { w: Math.round(w * s), h: Math.round(h * s) };
}
