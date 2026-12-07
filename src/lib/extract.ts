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

const STRENGTH_RE =
  /(?<![\d.,])\d+(?:[.,]\d+)?\s?(?:mg|mcg|µg|μg|ug|g|ml|iu|i\.u\.|micrograms?|mikrogramm|milligrams?)(?![a-z])/gi;

/** Per-unit strengths such as 200 mg, 0.5 g, 100 mcg, 400 IU, 5 ml. */
export function extractStrengths(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(STRENGTH_RE)) {
    const value = match[0].replace(/\s+/g, ' ').trim();
    if (!found.some((item) => item.replace(/\s/g, '').toLowerCase() === value.replace(/\s/g, '').toLowerCase())) {
      found.push(value);
    }
    if (found.length >= 3) break;
  }
  return found;
}

const EN_MEDICINE = /\b(?:tablets?|capsules?|caplets?|softgels?|lozenges?|dosage|dose|tabletten?|filmtabletten|kapseln?|comprim[ée]s?|g[ée]lules?)\b|\btake\s+\d/i;
const NUTRITION =
  /ingredients?|nutrition|energy|kcal|\bkj\b|sugars?|protein|\bfat\b|zutaten|ingr[ée]dients|nrv|per\s?100|每\s?100|配料|营养|能量|蛋白|脂肪|碳水|钠/i;
const STRENGTH_CUE = /\b\d+(?:[.,]\d+)?\s?(?:mg|mcg|µg|μg|iu|mikrogramm|micrograms?)\b/i;

/** English and European medicine words, or a strength on a label that is not a food panel. */
export function hasMedicineCue(text: string, knownDrug = false): boolean {
  if (EN_MEDICINE.test(text)) return true;
  return knownDrug && STRENGTH_CUE.test(text) && !NUTRITION.test(text);
}

const DOSAGE_RES = [
  /\btake\s+\d+(?:\s*(?:or|to|-)\s*\d+)?\s*(?:tablets?|capsules?|caplets?|softgels?)?[^\n.]{0,60}/gi,
  /\b\d+\s*(?:tablets?|capsules?|caplets?)\s+(?:every|once|twice|\d+\s*times|a day|daily)[^\n.]{0,40}/gi,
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
      const words = /[A-Za-z]{3,}/.test(match[0]) && !/[一-龥]/.test(match[0]);
      const value = (words ? match[0].replace(/\s+/g, ' ').trim() : match[0].replace(/\s+/g, '')).replace(/^规格[:：]/, '');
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
