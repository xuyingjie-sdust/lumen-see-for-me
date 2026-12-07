export type Box = { x: number; y: number; w: number; h: number; conf: number };
export type Direction = 'left' | 'right' | 'up' | 'down' | 'center' | 'none';
export type Distance = 'closer' | 'farther' | 'ok';
export type Guidance = { direction: Direction; distance: Distance; score: number };

const MIN_CONF = 0.5;
const DEAD_ZONE = 0.08;
const CLOSER_BELOW = 0.12;
const FARTHER_ABOVE = 0.62;
const SIZE_LOW = 0.08;
const SIZE_PEAK = 0.28;
const SIZE_HIGH = 0.75;
const CLIPPED_SIZE_FACTOR = 0.4;

const NONE: Guidance = { direction: 'none', distance: 'ok', score: 0 };

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

const isUsable = (b: Box, frameW: number, frameH: number): boolean =>
  b.conf >= MIN_CONF &&
  b.w > 0 &&
  b.h > 0 &&
  b.x < frameW &&
  b.y < frameH &&
  b.x + b.w > 0 &&
  b.y + b.h > 0;

export function computeGuidance(boxes: Box[], frameW: number, frameH: number): Guidance {
  if (!(frameW > 0) || !(frameH > 0)) return { ...NONE };

  const kept = boxes.filter((b) => isUsable(b, frameW, frameH));
  if (kept.length === 0) return { ...NONE };

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of kept) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }

  const clipped = minX < 0 || minY < 0 || maxX > frameW || maxY > frameH;
  const x0 = Math.max(0, minX);
  const y0 = Math.max(0, minY);
  const x1 = Math.min(frameW, maxX);
  const y1 = Math.min(frameH, maxY);

  const dx = (x0 + x1) / 2 - frameW / 2;
  const dy = (y0 + y1) / 2 - frameH / 2;

  let direction: Direction;
  if (Math.abs(dx) <= DEAD_ZONE * frameW && Math.abs(dy) <= DEAD_ZONE * frameH) {
    direction = 'center';
  } else if (Math.abs(dx) / frameW >= Math.abs(dy) / frameH) {
    direction = dx < 0 ? 'left' : 'right';
  } else {
    direction = dy < 0 ? 'up' : 'down';
  }

  const coverage = ((x1 - x0) * (y1 - y0)) / (frameW * frameH);
  let distance: Distance = 'ok';
  if (coverage > FARTHER_ABOVE || clipped) distance = 'farther';
  else if (coverage < CLOSER_BELOW) distance = 'closer';

  const alignment = 1 - Math.min(1, Math.hypot(dx / (0.5 * frameW), dy / (0.5 * frameH)));
  const size =
    coverage <= SIZE_PEAK
      ? (coverage - SIZE_LOW) / (SIZE_PEAK - SIZE_LOW)
      : (SIZE_HIGH - coverage) / (SIZE_HIGH - SIZE_PEAK);
  const clippedSize = clamp01(size) * (clipped ? CLIPPED_SIZE_FACTOR : 1);

  return { direction, distance, score: clamp01(alignment * clippedSize) };
}
