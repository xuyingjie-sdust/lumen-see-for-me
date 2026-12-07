import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FramingBeeper,
  HINTS,
  SpeechHintThrottler,
  beepIntervalMs,
  hintFor,
} from '../src/framing/audio.js';
import type { Guidance } from '../src/framing/guidance.js';

const g = (
  direction: Guidance['direction'],
  distance: Guidance['distance'] = 'ok',
): Guidance => ({ direction, distance, score: 0.5 });

describe('hintFor', () => {
  it('matches the hint table', () => {
    expect(HINTS.left).toEqual({ zh: '往左一点', en: 'Move left a bit' });
    expect(HINTS.right).toEqual({ zh: '往右一点', en: 'Move right a bit' });
    expect(HINTS.up).toEqual({ zh: '往上一点', en: 'Move up a bit' });
    expect(HINTS.down).toEqual({ zh: '往下一点', en: 'Move down a bit' });
    expect(HINTS.closer).toEqual({ zh: '拿近一点', en: 'Move closer' });
    expect(HINTS.farther).toEqual({ zh: '拿远一点', en: 'Move farther' });
    expect(HINTS.locked).toEqual({ zh: '对准了', en: 'Framed' });
  });

  it('defaults to Chinese and switches to English', () => {
    expect(hintFor(g('left'))).toBe('往左一点');
    expect(hintFor(g('left'), 'en')).toBe('Move left a bit');
    expect(hintFor(g('right'))).toBe('往右一点');
    expect(hintFor(g('up'))).toBe('往上一点');
    expect(hintFor(g('down'))).toBe('往下一点');
    expect(hintFor(g('center'))).toBe('对准了');
    expect(hintFor(g('center'), 'en')).toBe('Framed');
  });

  it('says nothing when there is no subject', () => {
    expect(hintFor(g('none'))).toBe('');
    expect(hintFor(g('none', 'closer'))).toBe('');
    expect(hintFor(g('none', 'farther'), 'en')).toBe('');
  });

  it('gives distance priority over direction', () => {
    expect(hintFor(g('left', 'closer'))).toBe('拿近一点');
    expect(hintFor(g('right', 'farther'), 'en')).toBe('Move farther');
    expect(hintFor(g('center', 'closer'))).toBe('拿近一点');
  });
});

describe('SpeechHintThrottler', () => {
  it('suppresses the same hint within the gap and repeats it after', () => {
    let t = 0;
    const speak = vi.fn();
    const throttler = new SpeechHintThrottler({ speak, now: () => t });

    expect(throttler.consider(g('left'))).toBe('往左一点');
    t = 1499;
    expect(throttler.consider(g('left'))).toBeNull();
    t = 1500;
    expect(throttler.consider(g('left'))).toBe('往左一点');
    expect(speak).toHaveBeenCalledTimes(2);
    expect(speak).toHaveBeenNthCalledWith(1, '往左一点');
  });

  it('lets a different hint through immediately', () => {
    let t = 0;
    const speak = vi.fn();
    const throttler = new SpeechHintThrottler({ speak, now: () => t });
    throttler.consider(g('left'));
    t = 100;
    expect(throttler.consider(g('right'))).toBe('往右一点');
    expect(speak).toHaveBeenCalledTimes(2);
  });

  it('never speaks when there is no hint', () => {
    const speak = vi.fn();
    const throttler = new SpeechHintThrottler({ speak, now: () => 0 });
    expect(throttler.consider(g('none'))).toBeNull();
    expect(throttler.consider(g('none', 'farther'), 'en')).toBeNull();
    expect(speak).not.toHaveBeenCalled();
  });

  it('speaks only emitted hints, in the requested locale', () => {
    let t = 0;
    const speak = vi.fn();
    const throttler = new SpeechHintThrottler({ speak, now: () => t });
    throttler.consider(g('up'), 'en');
    t = 10;
    throttler.consider(g('up'), 'en');
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledWith('Move up a bit');
  });

  it('honours a custom gap', () => {
    let t = 0;
    const speak = vi.fn();
    const throttler = new SpeechHintThrottler({ speak, now: () => t, gapMs: 50 });
    throttler.consider(g('down'));
    t = 49;
    expect(throttler.consider(g('down'))).toBeNull();
    t = 50;
    expect(throttler.consider(g('down'))).toBe('往下一点');
  });

  it('does not throw without an injected speak', () => {
    const throttler = new SpeechHintThrottler({ now: () => 0 });
    expect(throttler.consider(g('center'))).toBe('对准了');
  });
});

const makeAudioContext = () => {
  const created = { oscillators: 0, gains: 0 };
  const ctx = {
    currentTime: 0,
    destination: {},
    createOscillator() {
      created.oscillators += 1;
      return {
        type: 'sine',
        frequency: { value: 0 },
        connect() {},
        start() {},
        stop() {},
      };
    },
    createGain() {
      created.gains += 1;
      return {
        gain: { setValueAtTime() {}, linearRampToValueAtTime() {} },
        connect() {},
      };
    },
  };
  return { ctx, created };
};

describe('beepIntervalMs', () => {
  it('shrinks as the score rises', () => {
    expect(beepIntervalMs(0)).toBe(900);
    expect(beepIntervalMs(1)).toBe(120);
    expect(beepIntervalMs(0.5)).toBe(510);
    let previous = beepIntervalMs(0);
    for (let s = 0.1; s <= 1; s += 0.1) {
      const current = beepIntervalMs(s);
      expect(current).toBeLessThan(previous);
      previous = current;
    }
  });

  it('clamps out-of-range scores', () => {
    expect(beepIntervalMs(-3)).toBe(900);
    expect(beepIntervalMs(7)).toBe(120);
    expect(beepIntervalMs(Number.NaN)).toBe(900);
  });
});

describe('FramingBeeper', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('exposes the interval for the current score', () => {
    const beeper = new FramingBeeper();
    beeper.setScore(0.25);
    expect(beeper.intervalMs()).toBe(beepIntervalMs(0.25));
    expect(beeper.intervalMs(1)).toBe(120);
  });

  it('schedules beeps at the interval while running', () => {
    vi.useFakeTimers();
    const { ctx, created } = makeAudioContext();
    const beeper = new FramingBeeper({ audioContext: ctx });
    beeper.setScore(1);
    beeper.start();
    expect(created.oscillators).toBe(1);
    vi.advanceTimersByTime(120);
    expect(created.oscillators).toBe(2);
    expect(created.gains).toBe(2);
    beeper.stop();
    vi.advanceTimersByTime(1000);
    expect(created.oscillators).toBe(2);
  });

  it('does not schedule anything without an audio context', () => {
    vi.useFakeTimers();
    const beeper = new FramingBeeper();
    beeper.start();
    vi.advanceTimersByTime(5000);
    expect(vi.getTimerCount()).toBe(0);
    beeper.stop();
  });
});
