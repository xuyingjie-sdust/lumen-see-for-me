import { describe, expect, it } from 'vitest';
import { computeGuidance, type Box } from '../src/framing/guidance.js';

const W = 1000;
const H = 1000;

const box = (x: number, y: number, w: number, h: number, conf = 0.9): Box => ({ x, y, w, h, conf });

describe('computeGuidance', () => {
  it('reports a centered, well-sized box as framed', () => {
    const g = computeGuidance([box(200, 200, 600, 600)], W, H);
    expect(g.direction).toBe('center');
    expect(g.distance).toBe('ok');
    expect(g.score).toBeGreaterThan(0.75);
  });

  it('scores above 0.75 for centered boxes covering 25-35% of the frame', () => {
    for (const side of [500, 540, 560, 580]) {
      const g = computeGuidance([box((W - side) / 2, (H - side) / 2, side, side)], W, H);
      expect(g.direction).toBe('center');
      expect(g.distance).toBe('ok');
      expect(g.score).toBeGreaterThan(0.75);
    }
  });

  it('tells the phone to move toward the subject offset', () => {
    expect(computeGuidance([box(100, 400, 200, 200)], W, H).direction).toBe('left');
    expect(computeGuidance([box(700, 400, 200, 200)], W, H).direction).toBe('right');
    expect(computeGuidance([box(400, 100, 200, 200)], W, H).direction).toBe('up');
    expect(computeGuidance([box(400, 700, 200, 200)], W, H).direction).toBe('down');
  });

  it('stays in the dead zone for small offsets', () => {
    expect(computeGuidance([box(240, 200, 600, 600)], W, H).direction).toBe('center');
    expect(computeGuidance([box(200, 180, 600, 600)], W, H).direction).toBe('center');
  });

  it('picks the dominant axis', () => {
    expect(computeGuidance([box(50, 100, 200, 200)], W, H).direction).toBe('left');
    expect(computeGuidance([box(100, 50, 200, 200)], W, H).direction).toBe('up');
  });

  it('asks for closer on a tiny centered box', () => {
    const g = computeGuidance([box(450, 450, 100, 100)], W, H);
    expect(g.direction).toBe('center');
    expect(g.distance).toBe('closer');
    expect(g.score).toBeLessThan(0.75);
  });

  it('asks for farther on a huge box', () => {
    const g = computeGuidance([box(50, 50, 900, 900)], W, H);
    expect(g.distance).toBe('farther');
    expect(g.score).toBeLessThan(0.75);
  });

  it('asks for farther on a box clipped by an edge', () => {
    const g = computeGuidance([box(-100, 350, 400, 300)], W, H);
    expect(g.distance).toBe('farther');
    expect(g.score).toBeLessThan(0.75);
  });

  it('returns nothing to say without usable boxes', () => {
    expect(computeGuidance([], W, H)).toEqual({ direction: 'none', distance: 'ok', score: 0 });
    expect(computeGuidance([box(200, 200, 600, 600, 0.49)], W, H)).toEqual({
      direction: 'none',
      distance: 'ok',
      score: 0,
    });
    expect(computeGuidance([box(200, 200, 0, 600)], W, H).direction).toBe('none');
    expect(computeGuidance([box(-500, -500, 100, 100)], W, H).direction).toBe('none');
    expect(computeGuidance([box(1200, 400, 100, 100)], W, H).direction).toBe('none');
  });

  it('ignores low-confidence boxes when a confident one exists', () => {
    const g = computeGuidance([box(0, 0, 200, 200, 0.2), box(200, 200, 600, 600)], W, H);
    expect(g.direction).toBe('center');
    expect(g.distance).toBe('ok');
  });

  it('unions multiple confident boxes', () => {
    const g = computeGuidance([box(100, 300, 250, 250), box(380, 350, 250, 250)], W, H);
    expect(g.direction).toBe('left');
    expect(g.distance).toBe('ok');
  });

  it('keeps the score inside [0, 1] and does not mutate inputs', () => {
    const boxes: Box[] = [box(200, 200, 600, 600), box(-40, 100, 900, 80), box(700, 700, 500, 500)];
    const snapshot = JSON.stringify(boxes);
    for (const g of [
      computeGuidance(boxes, W, H),
      computeGuidance([box(0, 0, 5000, 5000)], W, H),
      computeGuidance([box(490, 490, 5, 5)], W, H),
    ]) {
      expect(g.score).toBeGreaterThanOrEqual(0);
      expect(g.score).toBeLessThanOrEqual(1);
    }
    expect(JSON.stringify(boxes)).toBe(snapshot);
  });
});
