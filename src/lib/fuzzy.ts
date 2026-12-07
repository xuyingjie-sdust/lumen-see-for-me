export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const row = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) row[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const tmp = row[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return row[b.length];
}

export function normalizedDistance(a: string, b: string): number {
  const n = Math.max(a.length, b.length);
  if (n === 0) return 0;
  return levenshtein(a, b) / n;
}

export function normalizeToken(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·,，.。()（）[\]【】\-_/]/g, '')
    .replace(/0/g, 'o')
    .replace(/1/g, 'l');
}

/** Same as fuzzyNameMatch, for strings already passed through normalizeToken. */
export function fuzzyNormalizedMatch(left: string, right: string): boolean {
  if (right.length < 2 || left.length < 2) return false;
  if (left === right) return true;
  if (Math.abs(left.length - right.length) > 1) return false;
  if (left.includes(right) || right.includes(left)) return true;
  const n = Math.max(left.length, right.length);
  const limit = n >= 8 ? 2 : 1;
  const distance = levenshtein(left, right);
  return distance <= limit && distance / n <= 0.34;
}

/** True when two names are the same drug under typical OCR noise. */
export function fuzzyNameMatch(hay: string, needle: string): boolean {
  return fuzzyNormalizedMatch(normalizeToken(hay), normalizeToken(needle));
}
