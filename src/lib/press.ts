const MARKS = [25, 50, 75, 100] as const;

export function nextMilestones(ratio: number, already: ReadonlySet<number>): number[] {
  if (!Number.isFinite(ratio)) return [];
  const pct = Math.max(0, Math.min(100, ratio * 100));
  return MARKS.filter((mark) => pct >= mark && !already.has(mark));
}

export function classifyPress(durationMs: number): 'tap' | 'retake' {
  return durationMs >= 600 ? 'retake' : 'tap';
}
