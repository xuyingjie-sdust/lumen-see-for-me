export type Price = { name: string; amount: number; raw: string };

export function extractPrices(text: string): Price[] {
  const prices: Price[] = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const yuan = /^(.*?)(\d+(?:\.\d{1,2})?)\s*元\s*$/.exec(trimmed);
    const symbol = /^(.*?)[¥￥]\s*(\d+(?:\.\d{1,2})?)\s*$/.exec(trimmed);
    const match = yuan ?? symbol;
    if (!match) continue;
    const name = match[1].replace(/[\s:：\-—|]+$/g, '').trim();
    const amount = Number(match[2]);
    if (!name || !Number.isFinite(amount)) continue;
    prices.push({ name, amount, raw: trimmed });
  }
  return prices;
}

const DOSAGE_RES = [
  /一次\s*\d+\s*[片粒袋支包]\s*[，,、]?\s*一日\s*\d+\s*次/g,
  /每次\s*\d+(?:\.\d+)?\s*(?:mg|g|ml|毫克|克|毫升|片|粒)/gi,
  /规格\s*[:：]\s*[^\n]+/g,
  /\d+(?:\.\d+)?\s*(?:mg|g|ml|毫克|克|毫升)\s*[×xX*]\s*\d+\s*[片粒袋]/gi,
];

export function extractDosages(text: string): string[] {
  const found: string[] = [];
  for (const pattern of DOSAGE_RES) {
    const re = new RegExp(pattern.source, pattern.flags);
    for (const match of text.matchAll(re)) {
      const value = match[0].replace(/\s+/g, '').replace(/^规格[:：]/, '');
      if (!found.includes(value)) found.push(value);
    }
  }
  return found;
}

export type Hazard = { zh: string; en: string };

const HAZARDS: { re: RegExp; zh: string; en: string }[] = [
  { re: /小心地滑|地面湿滑|wet floor/i, zh: '小心地滑', en: 'wet floor' },
  { re: /台阶/, zh: '台阶', en: 'steps' },
  { re: /高压/, zh: '高压', en: 'high voltage' },
  { re: /小心碰头/, zh: '小心碰头', en: 'low headroom' },
];

export function extractHazards(text: string): Hazard[] {
  return HAZARDS.filter((item) => item.re.test(text)).map(({ zh, en }) => ({ zh, en }));
}

/** Collapse OCR spaces that Tesseract inserts between Chinese characters, without joining lines. */
export function normalizeOcr(text: string): string {
  let value = text.normalize('NFKC').replace(/\r/g, '');
  const gap = '[^\\S\\n]+';
  value = value.replace(new RegExp(`([一-龥])${gap}(?=[一-龥])`, 'g'), '$1');
  value = value.replace(new RegExp(`([一-龥])${gap}(?=\\d)`, 'g'), '$1');
  value = value.replace(new RegExp(`(\\d)${gap}(?=[一-龥])`, 'g'), '$1');
  value = value.replace(new RegExp(`(\\d)${gap}(?=[年月日])`, 'g'), '$1');
  value = value.replace(new RegExp(`([年月日])${gap}(?=\\d)`, 'g'), '$1');
  return value;
}

export function signalCount(text: string): number {
  return (text.match(/[A-Za-z]|[一-龥]/g) ?? []).length;
}
