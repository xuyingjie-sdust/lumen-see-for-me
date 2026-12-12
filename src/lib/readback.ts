export const RATES = [
  { id: 'slower', value: 0.5 },
  { id: 'slow', value: 0.7 },
  { id: 'normal', value: 0.96 },
] as const;

export const DEFAULT_RATE = 0.96;

/** Only the three offered speeds are valid; anything stored or typed elsewhere falls back to normal. */
export function parseRate(raw: string | null | undefined): number {
  const value = Number(raw);
  return RATES.some((rate) => rate.value === value) ? value : DEFAULT_RATE;
}

/** Pause between sentences. Slow speeds get a gap so each sentence lands before the next. */
export function gapMs(rate: number): number {
  if (rate <= 0.5) return 800;
  if (rate <= 0.7) return 450;
  return 0;
}

const MAX_PART = 140;

/** One sentence per part, so "repeat last sentence" has a clear unit. Very long sentences split at commas. */
export function splitSentences(text: string): string[] {
  const sentences = text
    .split(/(?<=[。！？；.!?;])\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= MAX_PART) {
      out.push(sentence);
      continue;
    }
    let buf = '';
    for (const piece of sentence.split(/(?<=[，,、])/)) {
      if (buf && (buf + piece).length > MAX_PART) {
        out.push(buf);
        buf = piece;
      } else {
        buf += piece;
      }
    }
    if (buf) out.push(buf);
  }
  return out;
}

/** Tracks which sentence is being read so R can go back one unit. */
export class Readback {
  readonly parts: string[];
  private started = -1;
  private finished = false;

  constructor(parts: string[]) {
    this.parts = parts;
  }

  begin(index: number): void {
    this.started = index;
    this.finished = false;
  }

  finish(): void {
    this.finished = true;
  }

  /**
   * What R does. Mid-speech: say the current sentence again, then carry on with the rest.
   * After the end: say the last sentence once.
   */
  repeat(): { from: number; to: number } | null {
    if (!this.parts.length || this.started < 0) return null;
    return { from: this.started, to: this.finished ? this.started + 1 : this.parts.length };
  }
}
