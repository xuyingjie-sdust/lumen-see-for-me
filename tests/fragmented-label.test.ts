import { describe, expect, it } from 'vitest';
import { computeGuidance, type Box } from '../src/framing/guidance.js';

// Known limitation: a glossy curved bottle label fragments into scattered OCR strips.
// The union spans the stray edge fragment, so the guidance is wrong even though the
// bottle is roughly centered. Pinned here, not special-cased away.
describe('fragmented glossy bottle label', () => {
  const frameW = 1280;
  const frameH = 720;
  const fragments: Box[] = [
    { x: 520, y: 300, w: 90, h: 26, conf: 0.91 },
    { x: 560, y: 340, w: 110, h: 24, conf: 0.87 },
    { x: 505, y: 380, w: 70, h: 28, conf: 0.83 },
    { x: 1230, y: 250, w: 70, h: 40, conf: 0.79 },
  ];

  it('misreads a roughly centered bottle as off-center and too close', () => {
    const g = computeGuidance(fragments, frameW, frameH);
    expect(g.direction).toBe('right');
    expect(g.distance).toBe('farther');
    expect(g.score).toBeLessThan(0.2);
  });

  it('gets it right once the label reads as one well-sized box', () => {
    const whole: Box = { x: 320, y: 160, w: 640, h: 400, conf: 0.9 };
    const g = computeGuidance([whole], frameW, frameH);
    expect(g.direction).toBe('center');
    expect(g.distance).toBe('ok');
    expect(g.score).toBeGreaterThan(0.75);
  });
});
