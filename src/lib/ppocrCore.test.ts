import { describe, expect, it } from 'vitest';
import { capBoxes, fitSide, orderLines, readCapped, ringCanvas, PP_LIMITS, type DetBox, type RecLine } from './ppocrCore';

const box = (x: number, y: number, w: number, h: number) =>
  [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ] as [number, number][] as RecLine['box'];

describe('ppocrCore', () => {
  it('orders lines into rows top to bottom, left to right', () => {
    const lines: RecLine[] = [
      { text: '2027.08', mean: 0.9, box: box(120, 52, 80, 20) },
      { text: 'EXP', mean: 0.9, box: box(10, 50, 40, 22) },
      { text: '有效期至', mean: 0.9, box: box(10, 10, 90, 20) },
    ];
    expect(orderLines(lines)).toBe('有效期至\nEXP 2027.08');
  });

  it('drops tiny boxes and keeps the largest', () => {
    const boxes = [box(0, 0, 300, 30), box(0, 40, 50, 4), ...Array.from({ length: 200 }, (_, i) => box(0, i * 20, 20 + i, 12))];
    const kept = capBoxes(boxes.map((b) => ({ box: b })));
    expect(kept.length).toBe(PP_LIMITS.maxBoxes);
    expect(kept[0].box).toBe(boxes[0]);
    expect(kept.some((k) => k.box === boxes[1])).toBe(false);
  });

  it('recognises in chunks and never more than the cap', async () => {
    const calls: number[] = [];
    const found: DetBox[] = Array.from({ length: 300 }, (_, i) => ({ box: box(0, i * 30, 100, 20), img: null, style: null }));
    const engine = {
      det: async () => found,
      rec: async (b: DetBox[]) => {
        calls.push(b.length);
        return b.map((d) => ({ text: 'x', mean: 0.9, box: d.box }));
      },
    };
    const r = await readCapped(engine, {} as ImageData);
    expect(r).toMatchObject({ boxes: 300, kept: PP_LIMITS.maxBoxes });
    expect(Math.max(...calls)).toBeLessThanOrEqual(PP_LIMITS.recChunk);
    expect(calls.reduce((a, b) => a + b, 0)).toBe(PP_LIMITS.maxBoxes);
  });

  it('reuses three canvases', () => {
    let made = 0;
    const get = ringCanvas((w, h) => {
      made++;
      return { width: w, height: h };
    });
    const seen = new Set(Array.from({ length: 50 }, (_, i) => get(10 + i, 10)));
    expect(made).toBe(3);
    expect(seen.size).toBe(3);
    expect(get(7, 9)).toMatchObject({ width: 7, height: 9 });
  });

  it('fits the longer side', () => {
    expect(fitSide(3000, 4000)).toEqual({ w: 960, h: 1280 });
    expect(fitSide(800, 600)).toEqual({ w: 800, h: 600 });
  });
});
