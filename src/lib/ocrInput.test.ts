import { describe, expect, it } from 'vitest';
import { ocrInputSize } from './ocrInput';

describe('OCR input size', () => {
  it('scales a 2000 px label to a 1280 px long edge and keeps the ratio', () => {
    expect(ocrInputSize(2000, 846)).toEqual({ width: 1280, height: 541, scaled: true });
  });
  it('scales a portrait phone photo by its long edge', () => {
    expect(ocrInputSize(3024, 4032)).toEqual({ width: 960, height: 1280, scaled: true });
  });
  it('leaves small images alone', () => {
    expect(ocrInputSize(1280, 700)).toEqual({ width: 1280, height: 700, scaled: false });
    expect(ocrInputSize(640, 480)).toEqual({ width: 640, height: 480, scaled: false });
  });
});
