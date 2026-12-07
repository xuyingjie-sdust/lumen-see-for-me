export type CompareSide = {
  title: string | null;
  normalizedText: string;
  expiryText?: string | null;
};

export type CompareReport = {
  same: boolean;
  ingredientA: string;
  ingredientB: string;
  speechZh: string;
  speechEn: string;
};

function ingredientFrom(side: CompareSide): string {
  const listed = side.normalizedText.match(/(?:主要成分|成份|成分)\s*[:：]\s*([^\n]+)/);
  const raw = (listed?.[1] ?? side.title ?? '').replace(/\s+/g, '');
  return raw.replace(/[（(].*?[）)]/g, '');
}

export function sameActiveIngredient(a: string, b: string): boolean {
  if (a.length < 2 || b.length < 2) return false;
  return a === b || a.includes(b) || b.includes(a);
}

export function compareMedicines(a: CompareSide, b: CompareSide): CompareReport {
  const ingredientA = ingredientFrom(a);
  const ingredientB = ingredientFrom(b);
  const same = sameActiveIngredient(ingredientA, ingredientB);
  const nameA = a.title ?? (ingredientA || '未命名');
  const nameB = b.title ?? (ingredientB || '未命名');
  const extraA = a.expiryText ? `，${a.expiryText}` : '';
  const extraB = b.expiryText ? `，${b.expiryText}` : '';
  const speechZh = same
    ? `甲，${nameA}${extraA}。乙，${nameB}${extraB}。有效成分相同。`
    : `甲，${nameA}${extraA}。乙，${nameB}${extraB}。不是同一种。`;
  const speechEn = same
    ? `First, ${nameA}. Second, ${nameB}. Same active ingredient.`
    : `First, ${nameA}. Second, ${nameB}. Not the same drug.`;
  return { same, ingredientA, ingredientB, speechZh, speechEn };
}

export function medicinesMentioned(text: string, title: string | null, medicines: string[]): string[] {
  const hay = `${title ?? ''}\n${text}`.replace(/\s+/g, '').toLowerCase();
  const hits: string[] = [];
  for (const medicine of medicines) {
    const key = medicine.replace(/\s+/g, '').toLowerCase();
    if (key.length < 2 || hits.includes(medicine)) continue;
    if (hay.includes(key)) hits.push(medicine);
  }
  return hits;
}
