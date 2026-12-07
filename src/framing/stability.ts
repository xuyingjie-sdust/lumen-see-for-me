import type { Guidance } from './guidance.js';

export type FramingStabilityOptions = {
  threshold?: number;
  holdMs?: number;
  now?: () => number;
};

export class FramingStability {
  private readonly threshold: number;
  private readonly holdMs: number;
  private readonly now: () => number;
  private heldSince: number | null = null;

  constructor({ threshold = 0.75, holdMs = 600, now = () => Date.now() }: FramingStabilityOptions = {}) {
    this.threshold = threshold;
    this.holdMs = holdMs;
    this.now = now;
  }

  update(guidance: Guidance): void {
    this.heldSince = guidance.score > this.threshold ? (this.heldSince ?? this.now()) : null;
  }

  shouldAutoCapture(): boolean {
    return this.heldSince !== null && this.now() - this.heldSince >= this.holdMs;
  }

  reset(): void {
    this.heldSince = null;
  }
}
