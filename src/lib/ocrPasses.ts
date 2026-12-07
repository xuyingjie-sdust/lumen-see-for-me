import { normalizeOcr } from './extract';

const INGREDIENTS = /配料表?|原料|原材料|成分|ingredients?|zutaten|ingr[ée]dients|ingredientes|ingredienti|ingrediënten/i;

/** Letters and Chinese characters of ingredient text: after an ingredients word, or the whole read when there is none. */
export function ingredientChars(raw: string): number {
  const text = normalizeOcr(raw);
  const match = INGREDIENTS.exec(text);
  const section = match ? text.slice(match.index + match[0].length).split(/\n\s*\n/)[0].slice(0, 600) : text;
  return (section.match(/[A-Za-z]|[一-龥]/g) ?? []).length;
}

/**
 * A second Tesseract pass in SPARSE_TEXT mode finds scattered words a single-block pass drops,
 * at the cost of a second recognition. Run it only when the first pass read under 30 characters.
 */
export function needsSparsePass(firstPass: string): boolean {
  return ingredientChars(firstPass) < 30;
}

export function joinPasses(first: string, second: string): string {
  return second.trim() ? `${first}\n${second}` : first;
}
