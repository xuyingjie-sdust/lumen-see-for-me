export type BuzzKind = 'tap' | 'ready' | 'alert' | 'error';

const PATTERNS: Record<BuzzKind, number | number[]> = {
  tap: 18,
  ready: [25, 40, 25],
  alert: [80, 50, 80, 50, 140],
  error: [45, 35, 45],
};

export function buzz(kind: BuzzKind, enabled: boolean): void {
  if (!enabled || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  navigator.vibrate(PATTERNS[kind]);
}
