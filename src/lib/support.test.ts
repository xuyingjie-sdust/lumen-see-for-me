import { describe, expect, it } from 'vitest';
import { livePoliteness, wantsFullDisclaimer } from './a11y';
import { fuzzyNameMatch, levenshtein, normalizedDistance } from './fuzzy';
import { detectCaps, hapticsAllowed, resolveMemoryMode } from './memory';
import { enqueueModel } from './modelQueue';
import { classifyPress, nextMilestones } from './press';

describe('fuzzy names', () => {
  it('accepts one OCR substitution and rejects a different drug', () => {
    expect(levenshtein('布洛芬', '布络芬')).toBe(1);
    expect(normalizedDistance('对乙酰氨基酚', '对乙酷氨基酚')).toBeLessThan(0.34);
    expect(fuzzyNameMatch('布络芬', '布洛芬')).toBe(true);
    expect(fuzzyNameMatch('acetamin0phen', 'acetaminophen')).toBe(true);
    expect(fuzzyNameMatch('氯雷他定', '布洛芬')).toBe(false);
  });
});

describe('memory mode', () => {
  it('skips large models on 4GB, without WebGPU, or on iOS', () => {
    expect(detectCaps({ deviceMemory: 4, gpu: {}, userAgent: 'Mozilla' }).lowMemory).toBe(true);
    expect(detectCaps({ deviceMemory: 8, userAgent: 'Mozilla' }).lowMemory).toBe(true);
    expect(detectCaps({ deviceMemory: 8, gpu: {}, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' }).lowMemory).toBe(true);
    expect(detectCaps({ deviceMemory: 8, gpu: {}, userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }).lowMemory).toBe(false);
    expect(resolveMemoryMode('full', detectCaps({ deviceMemory: 2, userAgent: 'iPhone' }))).toBe('full');
    expect(resolveMemoryMode('low', detectCaps({ deviceMemory: 8, gpu: {}, userAgent: 'Mozilla' }))).toBe('low');
  });

  it('turns haptics off when motion is reduced', () => {
    expect(hapticsAllowed(true, true)).toBe(false);
    expect(hapticsAllowed(true, false)).toBe(true);
    expect(hapticsAllowed(false, false)).toBe(false);
  });
});

describe('press and download milestones', () => {
  it('treats 600ms as a retake', () => {
    expect(classifyPress(599)).toBe('tap');
    expect(classifyPress(600)).toBe('retake');
  });

  it('speaks each of 25, 50, 75, and 100 once', () => {
    const seen = new Set<number>();
    expect(nextMilestones(0.2, seen)).toEqual([]);
    expect(nextMilestones(0.25, seen)).toEqual([25]);
    seen.add(25);
    expect(nextMilestones(0.8, seen)).toEqual([50, 75]);
    seen.add(50);
    seen.add(75);
    expect(nextMilestones(1, seen)).toEqual([100]);
    seen.add(100);
    expect(nextMilestones(1, seen)).toEqual([]);
  });
});

describe('speech route', () => {
  it('uses the long disclaimer on first launch and on danger alerts', () => {
    expect(wantsFullDisclaimer(false, [])).toBe(true);
    expect(wantsFullDisclaimer(true, [])).toBe(false);
    expect(wantsFullDisclaimer(true, ['hazard-台阶'])).toBe(false);
    expect(wantsFullDisclaimer(true, ['soon'])).toBe(true);
    expect(wantsFullDisclaimer(true, ['allergen'])).toBe(true);
    expect(wantsFullDisclaimer(true, ['taking'])).toBe(true);
    expect(wantsFullDisclaimer(true, ['same-ingredient'])).toBe(true);
    expect(wantsFullDisclaimer(true, ['expired'])).toBe(true);
  });

  it('sends speech to an assertive live region when a screen reader is on', () => {
    expect(livePoliteness(true)).toBe('assertive');
    expect(livePoliteness(false)).toBe('polite');
  });
});

describe('model queue', () => {
  it('does not start a second load until the first one finishes', async () => {
    const order: string[] = [];
    const first = enqueueModel(async () => {
      order.push('a-start');
      await new Promise((resolve) => setTimeout(resolve, 20));
      order.push('a-end');
    });
    const second = enqueueModel(async () => {
      order.push('b-start');
      order.push('b-end');
    });
    await Promise.all([first, second]);
    expect(order).toEqual(['a-start', 'a-end', 'b-start', 'b-end']);
  });
});
