import { describe, expect, it } from 'vitest';
import { gapMs, parseRate, Readback, splitSentences } from './readback';

describe('splitSentences', () => {
  it('splits Chinese and English sentences', () => {
    expect(splitSentences('已经过期。到期日是2025年1月15日。过敏原。花生、牛奶。')).toEqual([
      '已经过期。',
      '到期日是2025年1月15日。',
      '过敏原。',
      '花生、牛奶。',
    ]);
    expect(splitSentences('Expired. Peanut, milk.')).toEqual(['Expired.', 'Peanut, milk.']);
  });

  it('splits a very long sentence at commas and keeps every character', () => {
    const long = Array.from({ length: 60 }, (_, i) => `配料${i}`).join('，') + '。';
    const parts = splitSentences(long);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((part) => part.length <= 140)).toBe(true);
    expect(parts.join('')).toBe(long);
  });

  it('returns nothing for blank text', () => {
    expect(splitSentences('  ')).toEqual([]);
  });
});

describe('Readback.repeat', () => {
  const parts = ['一。', '二。', '三。'];

  it('does nothing before any sentence has started', () => {
    expect(new Readback(parts).repeat()).toBeNull();
  });

  it('mid-speech: repeats the current sentence and continues to the end', () => {
    const rb = new Readback(parts);
    rb.begin(0);
    rb.begin(1);
    expect(rb.repeat()).toEqual({ from: 1, to: 3 });
  });

  it('after the end: repeats only the last sentence', () => {
    const rb = new Readback(parts);
    parts.forEach((_, i) => rb.begin(i));
    rb.finish();
    expect(rb.repeat()).toEqual({ from: 2, to: 3 });
  });

  it('a repeat that starts again clears the finished flag', () => {
    const rb = new Readback(parts);
    rb.begin(2);
    rb.finish();
    rb.begin(2);
    expect(rb.repeat()).toEqual({ from: 2, to: 3 });
  });
});

describe('speech rate', () => {
  it('accepts only the three offered speeds', () => {
    expect(parseRate('0.5')).toBe(0.5);
    expect(parseRate('0.7')).toBe(0.7);
    expect(parseRate('0.96')).toBe(0.96);
    expect(parseRate('3')).toBe(0.96);
    expect(parseRate(null)).toBe(0.96);
    expect(parseRate('abc')).toBe(0.96);
  });

  it('adds a longer pause at slower speeds', () => {
    expect(gapMs(0.96)).toBe(0);
    expect(gapMs(0.7)).toBeGreaterThan(0);
    expect(gapMs(0.5)).toBeGreaterThan(gapMs(0.7));
  });
});
