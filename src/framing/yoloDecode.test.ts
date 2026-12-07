import { describe, expect, it } from 'vitest';
import { computeGuidance } from './guidance.js';
import { decodeYoloDetections, letterbox, stageGuidance } from './yoloDecode.js';

describe('decodeYoloDetections', () => {
  it('turns one bottle anchor into a frame box', () => {
    const anchors = 4;
    const data = new Float32Array(84 * anchors);
    data[0 * anchors + 1] = 160;
    data[1 * anchors + 1] = 160;
    data[2 * anchors + 1] = 100;
    data[3 * anchors + 1] = 80;
    data[(4 + 39) * anchors + 1] = 0.92;
    const boxes = decodeYoloDetections({ data, dims: [1, 84, anchors] }, { scale: 1, padX: 0, padY: 0 });
    expect(boxes).toHaveLength(1);
    expect(boxes[0].conf).toBeCloseTo(0.92);
    expect(boxes[0].x).toBeCloseTo(110);
    expect(boxes[0].y).toBeCloseTo(120);
    expect(boxes[0].w).toBeCloseTo(100);
  });

  it('prefers a held class over a higher person score', () => {
    const anchors = 2;
    const data = new Float32Array(84 * anchors);
    data[0] = 80;
    data[anchors] = 80;
    data[2 * anchors] = 40;
    data[3 * anchors] = 40;
    data[(4 + 0) * anchors] = 0.99;
    data[1] = 200;
    data[anchors + 1] = 200;
    data[2 * anchors + 1] = 60;
    data[3 * anchors + 1] = 80;
    data[(4 + 39) * anchors + 1] = 0.6;
    const boxes = decodeYoloDetections({ data, dims: [1, 84, anchors] }, { scale: 1, padX: 0, padY: 0 });
    expect(boxes).toHaveLength(1);
    expect(boxes[0].x).toBeCloseTo(170);
  });
});

describe('stageGuidance', () => {
  const frame = { w: 200, h: 200 };
  const smallBottle = [{ x: 80, y: 80, w: 30, h: 40, conf: 0.9 }];
  const filled = [{ x: 40, y: 40, w: 120, h: 120, conf: 0.9 }];
  const text = [{ x: 50, y: 70, w: 100, h: 40, conf: 0.9 }];

  it('keeps coarse guidance while the object is still small', () => {
    const pick = stageGuidance(smallBottle, text, frame.w, frame.h);
    expect(pick.stage).toBe(1);
    expect(pick.guidance.distance).toBe('closer');
  });

  it('switches to text boxes once the object fills the frame', () => {
    const pick = stageGuidance(filled, text, frame.w, frame.h);
    expect(computeGuidance(filled, frame.w, frame.h).distance).toBe('ok');
    expect(pick.stage).toBe(2);
    expect(pick.guidance.direction).toBe(computeGuidance(text, frame.w, frame.h).direction);
  });

  it('uses text boxes when the locator is unavailable', () => {
    const pick = stageGuidance(null, text, frame.w, frame.h);
    expect(pick.stage).toBe(2);
  });
});

describe('letterbox', () => {
  it('pads the short side', () => {
    const fit = letterbox(160, 90, 640);
    expect(fit.scale).toBe(4);
    expect(fit.padY).toBeGreaterThan(0);
  });
});
