import type { Box } from './guidance.js';

/**
 * Cheap stand-in for a text detector: rows with many strong horizontal
 * edges become boxes. Swap this for another detector without changing
 * computeGuidance.
 */
export function detectTextBoxes(rgba: Uint8ClampedArray, width: number, height: number): Box[] {
  if (width < 8 || height < 8 || rgba.length < width * height * 4) return [];
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i += 1) {
    const o = i * 4;
    gray[i] = (rgba[o] * 77 + rgba[o + 1] * 150 + rgba[o + 2] * 29) >> 8;
  }

  const edgeRows: number[] = [];
  const rowEdges: boolean[][] = [];
  const minEdges = Math.max(4, Math.floor(width * 0.06));
  for (let y = 0; y < height; y += 1) {
    const edges = new Array<boolean>(width).fill(false);
    let count = 0;
    const row = y * width;
    for (let x = 1; x < width; x += 1) {
      if (Math.abs(gray[row + x] - gray[row + x - 1]) > 42) {
        edges[x] = true;
        count += 1;
      }
    }
    rowEdges.push(edges);
    if (count >= minEdges) edgeRows.push(y);
  }
  if (!edgeRows.length) return [];

  const boxes: Box[] = [];
  let runStart = edgeRows[0];
  let prev = edgeRows[0];
  const flush = (end: number) => {
    if (end - runStart < 2) return;
    let minX = width;
    let maxX = 0;
    for (let y = runStart; y <= end; y += 1) {
      const edges = rowEdges[y];
      for (let x = 0; x < width; x += 1) {
        if (!edges?.[x]) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    if (maxX > minX) boxes.push({ x: minX, y: runStart, w: maxX - minX + 1, h: end - runStart + 1, conf: 0.9 });
  };
  for (let i = 1; i < edgeRows.length; i += 1) {
    const y = edgeRows[i];
    if (y - prev > 2) {
      flush(prev);
      runStart = y;
    }
    prev = y;
  }
  flush(prev);
  return boxes;
}
