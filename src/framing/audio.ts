import type { Guidance } from './guidance.js';

export type Locale = 'zh' | 'en';

export const HINTS = {
  left: { zh: '往左一点', en: 'Move left a bit' },
  right: { zh: '往右一点', en: 'Move right a bit' },
  up: { zh: '往上一点', en: 'Move up a bit' },
  down: { zh: '往下一点', en: 'Move down a bit' },
  closer: { zh: '拿近一点', en: 'Move closer' },
  farther: { zh: '拿远一点', en: 'Move farther' },
  locked: { zh: '对准了', en: 'Framed' },
} as const;

export function hintFor(guidance: Guidance, locale: Locale = 'zh'): string {
  if (guidance.direction === 'none') return '';
  if (guidance.distance === 'closer') return HINTS.closer[locale];
  if (guidance.distance === 'farther') return HINTS.farther[locale];
  switch (guidance.direction) {
    case 'left':
      return HINTS.left[locale];
    case 'right':
      return HINTS.right[locale];
    case 'up':
      return HINTS.up[locale];
    case 'down':
      return HINTS.down[locale];
    default:
      return HINTS.locked[locale];
  }
}

export type SpeechHintThrottlerOptions = {
  speak?: (text: string) => void;
  now?: () => number;
  gapMs?: number;
};

export class SpeechHintThrottler {
  private readonly speak: (text: string) => void;
  private readonly now: () => number;
  private readonly gapMs: number;
  private lastHint: string | null = null;
  private lastAt = -Infinity;

  constructor({ speak = () => {}, now = () => Date.now(), gapMs = 1500 }: SpeechHintThrottlerOptions = {}) {
    this.speak = speak;
    this.now = now;
    this.gapMs = gapMs;
  }

  consider(guidance: Guidance, locale: Locale = 'zh'): string | null {
    const hint = hintFor(guidance, locale);
    if (hint === '') return null;
    const at = this.now();
    if (hint === this.lastHint && at - this.lastAt < this.gapMs) return null;
    this.lastHint = hint;
    this.lastAt = at;
    this.speak(hint);
    return hint;
  }
}

const MIN_INTERVAL_MS = 120;
const MAX_INTERVAL_MS = 900;

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

export function beepIntervalMs(score: number): number {
  return MAX_INTERVAL_MS - clamp01(score) * (MAX_INTERVAL_MS - MIN_INTERVAL_MS);
}

export type AudioContextLike = {
  currentTime: number;
  destination?: unknown;
  createOscillator(): any;
  createGain(): any;
};

export type FramingBeeperOptions = {
  audioContext?: AudioContextLike;
  now?: () => number;
};

const BEEP_FREQUENCY_HZ = 880;
const BEEP_PEAK_GAIN = 0.2;
const BEEP_ATTACK_S = 0.01;
const BEEP_RELEASE_S = 0.08;

export class FramingBeeper {
  private readonly audioContext?: AudioContextLike;
  private readonly now: () => number;
  private score = 0;
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor({ audioContext, now = () => Date.now() }: FramingBeeperOptions = {}) {
    this.audioContext = audioContext;
    this.now = now;
  }

  setScore(score: number): void {
    this.score = clamp01(score);
  }

  intervalMs(score: number = this.score): number {
    return beepIntervalMs(score);
  }

  start(): void {
    if (this.running || !this.audioContext) return;
    this.running = true;
    this.tick();
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private tick(): void {
    if (!this.running) return;
    const startedAt = this.now();
    this.beep();
    const elapsed = this.now() - startedAt;
    this.timer = setTimeout(() => this.tick(), Math.max(0, this.intervalMs() - elapsed));
  }

  private beep(): void {
    const ctx = this.audioContext;
    if (!ctx) return;
    const at = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = BEEP_FREQUENCY_HZ;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(BEEP_PEAK_GAIN, at + BEEP_ATTACK_S);
    gain.gain.linearRampToValueAtTime(0, at + BEEP_RELEASE_S);
    osc.connect(gain);
    gain.connect?.(ctx.destination);
    osc.start(at);
    osc.stop(at + BEEP_RELEASE_S + 0.01);
  }
}
