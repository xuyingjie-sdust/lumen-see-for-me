import { describe, expect, it } from 'vitest';
import { FramingStability } from '../src/framing/stability.js';
import type { Guidance } from '../src/framing/guidance.js';

const guidance = (score: number): Guidance => ({ direction: 'center', distance: 'ok', score });

describe('FramingStability', () => {
  it('needs the default 600ms hold', () => {
    let t = 0;
    const s = new FramingStability({ now: () => t });
    s.update(guidance(0.8));
    t = 599;
    expect(s.shouldAutoCapture()).toBe(false);
    t = 600;
    expect(s.shouldAutoCapture()).toBe(true);
  });

  it('restarts the hold after a low sample', () => {
    let t = 0;
    const s = new FramingStability({ now: () => t });
    s.update(guidance(0.8));
    t = 600;
    expect(s.shouldAutoCapture()).toBe(true);
    s.update(guidance(0.5));
    expect(s.shouldAutoCapture()).toBe(false);
    t = 1200;
    expect(s.shouldAutoCapture()).toBe(false);
    s.update(guidance(0.8));
    t = 1799;
    expect(s.shouldAutoCapture()).toBe(false);
    t = 1800;
    expect(s.shouldAutoCapture()).toBe(true);
  });

  it('does not count a score equal to the threshold', () => {
    let t = 0;
    const s = new FramingStability({ now: () => t });
    s.update(guidance(0.75));
    t = 5000;
    expect(s.shouldAutoCapture()).toBe(false);
    s.update(guidance(0.76));
    t = 5599;
    expect(s.shouldAutoCapture()).toBe(false);
    t = 5600;
    expect(s.shouldAutoCapture()).toBe(true);
  });

  it('is false without any sample', () => {
    const s = new FramingStability({ now: () => 0 });
    expect(s.shouldAutoCapture()).toBe(false);
  });

  it('reset clears the hold', () => {
    let t = 0;
    const s = new FramingStability({ now: () => t });
    s.update(guidance(0.9));
    t = 600;
    expect(s.shouldAutoCapture()).toBe(true);
    s.reset();
    expect(s.shouldAutoCapture()).toBe(false);
    s.update(guidance(0.9));
    t = 1199;
    expect(s.shouldAutoCapture()).toBe(false);
    t = 1200;
    expect(s.shouldAutoCapture()).toBe(true);
  });

  it('honours custom threshold and holdMs', () => {
    let t = 0;
    const s = new FramingStability({ threshold: 0.5, holdMs: 100, now: () => t });
    s.update(guidance(0.6));
    t = 99;
    expect(s.shouldAutoCapture()).toBe(false);
    t = 100;
    expect(s.shouldAutoCapture()).toBe(true);
  });

  it('keeps the hold across repeated high samples', () => {
    let t = 0;
    const s = new FramingStability({ now: () => t });
    for (let step = 0; step < 600; step += 100) {
      t = step;
      s.update(guidance(0.9));
    }
    expect(s.shouldAutoCapture()).toBe(false);
    t = 600;
    expect(s.shouldAutoCapture()).toBe(true);
  });

  it('works with the default clock', () => {
    const s = new FramingStability();
    s.update(guidance(1));
    expect(s.shouldAutoCapture()).toBe(false);
  });
});
