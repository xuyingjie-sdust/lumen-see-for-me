export type Currency = 'CNY' | 'USD' | 'EUR' | 'GBP' | null;
export type Price = { name: string; amount: number; raw: string; currency: Currency };

const SYMBOL: Record<string, Currency> = { '¥': 'CNY', '￥': 'CNY', 元: 'CNY', $: 'USD', '€': 'EUR', '£': 'GBP' };
const PANEL = /ingredients?|nutrition|energy|kcal|\bkj\b|protein|zutaten|nrv|per\s?100|每\s?100|配料|营养|能量/i;

function cleanName(raw: string): string {
  return raw.replace(/[\s:：\-—|.·…_]+$/g, '').trim();
}

/** Menu prices: 18元, ¥16, $8.99, €12.50, 12,50 €, £4, and a trailing 12.50 column on a menu line. */
export function extractPrices(text: string): Price[] {
  const prices: Price[] = [];
  const panel = PANEL.test(text);
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let name = '';
    let amountRaw = '';
    let currency: Currency = null;
    let m: RegExpExecArray | null;
    if ((m = /^(.*?)(\d+(?:\.\d{1,2})?)\s*元\s*$/.exec(trimmed))) [name, amountRaw, currency] = [m[1], m[2], 'CNY'];
    else if ((m = /^(.*?)([¥￥$€£])\s*(\d+(?:[.,]\d{1,2})?)\s*$/.exec(trimmed))) [name, amountRaw, currency] = [m[1], m[3], SYMBOL[m[2]]];
    else if ((m = /^(.*?)(\d+(?:[.,]\d{1,2})?)\s*([$€£])\s*$/.exec(trimmed))) [name, amountRaw, currency] = [m[1], m[2], SYMBOL[m[3]]];
    else if (!panel && (m = /^(.*?[A-Za-z一-龥].*?)[\s.·…_-]+(\d{1,3}[.,]\d{2})\s*$/.exec(trimmed))) {
      // a decimal price column on a menu line; never on an ingredient or nutrition panel
      if (/%|\d\s*(?:g|mg|ml|kcal|kj)\b/i.test(m[1])) continue;
      [name, amountRaw, currency] = [m[1], m[2], null];
    } else continue;
    name = cleanName(name);
    const amount = Number(amountRaw.replace(',', '.'));
    if (!name || !/[A-Za-z一-龥]{1}/.test(name) || !Number.isFinite(amount)) continue;
    prices.push({ name, amount, raw: trimmed, currency });
  }
  return prices;
}

export function priceText(price: Price, lang: 'zh' | 'en'): string {
  const amount = Number.isInteger(price.amount) ? String(price.amount) : price.amount.toFixed(2);
  if (lang === 'zh') {
    const unit = { CNY: '元', USD: '美元', EUR: '欧元', GBP: '英镑' }[price.currency ?? 'CNY'];
    return price.currency ? `${amount}${unit}` : amount;
  }
  const word = { CNY: 'yuan', USD: 'dollars', EUR: 'euros', GBP: 'pounds' }[price.currency ?? 'CNY'];
  return price.currency ? `${amount} ${word}` : amount;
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

const DOSAGE_FORM =
  /\b(?:tablets?|capsules?|caplets?|softgels?|lozenges?|tabletten?|filmtabletten|kapseln?|comprim[ée]s?|g[ée]lules?|ampoules?|suppositor(?:y|ies)|zäpfchen)\b/i;
const DOSING =
  /\btake\s+\d|\btake\s*[1lI|]\s*(?:tablets?|capsules?|caplets?)|\b(?:dosage|dose|directions|swallow|chew|dissolve|apply|einnehmen|einnahme|posologie|every\s+\d+\s*hours?|\d\s*times?\s+(?:a|per)\s+day|once\s+daily|twice\s+daily)\b|packungsbeilage|arzneimittel|rx only|\bnotice\b/i;
/** Pack wording: a count or strength next to the dosage form ("28 Tablets", "500 mg Capsules"). */
const PACK =
  /\b\d+\s*(?:mg\s+|film[\s-]?coated\s+|coated\s+)?(?:tablets?|capsules?|caplets?|tabletten|filmtabletten|kapseln|comprim[ée]s)\b|\beach\s+(?:tablet|capsule)\s+contains|\bmg\s+(?:tablets?|capsules?)\b|comprim[ée]s?\s+pellicul|\b(?:tablets?|capsules?|tabletten|kapseln)\s+\d+(?:[.,]\d+)?\s?(?:mg|mcg|µg|g)\b|\boral\s+use\b|\b(?:tablets?|capsules?)\s+(?:bp|usp)\b/i;
const NUTRITION =
  /ingredients?|nutrition|supplement\s*facts|serving|energy|kcal|\bkj\b|sugars?|protein|\bfat\b|zutaten|ingr[ée]dients|ingredientes|nrv|per\s?100|每\s?100|配料|原料|营养|能量|蛋白|脂肪|碳水|钠/i;
const STRENGTH_CUE = /\b\d+(?:[.,]\d+)?\s?(?:mg|mcg|µg|μg|iu|mikrogramm|micrograms?)\b/i;

/** Food and supplement panels: ingredient, nutrition or serving words. Never classed as medicine by soft cues. */
export function looksLikeFoodPanel(text: string): boolean {
  return NUTRITION.test(text);
}

/**
 * English and European medicine boxes: a dosage form or a strength, together with a dosing
 * word (take 1, dosage, directions, Einnahme) or a fully printed drug name, and no ingredient,
 * nutrition or supplement-facts words.
 */
export function hasMedicineCue(text: string, knownDrug = false): boolean {
  if (NUTRITION.test(text)) return false;
  const form = DOSAGE_FORM.test(text);
  const strength = STRENGTH_CUE.test(text);
  if ((form || strength) && DOSING.test(text)) return true;
  if (PACK.test(text)) return true;
  // without a dosing word, a dosage form or strength must come with a fully printed drug name
  return knownDrug && (form || strength);
}

const DOSAGE_RES = [
  /\btake\s+\d+(?:\s*(?:or|to|-)\s*\d+)?\s*(?:tablets?|capsules?|caplets?|softgels?)?[^\n.]{0,60}/gi,
  /\b\d+\s*(?:tablets?|capsules?|caplets?)\s+(?:every|once|twice|\d+\s*times|a day|daily)[^\n.]{0,40}/gi,
  /一次\s*\d+\s*[片粒袋支包]\s*[，,、]?\s*一日\s*\d+\s*次/g,
  /每次\s*\d+(?:\.\d+)?\s*(?:mg|g|ml|毫克|克|毫升|片|粒)/gi,
  /规格\s*[:：]\s*[^\n]+/g,
  /\d+(?:\.\d+)?\s*(?:mg|g|ml|毫克|克|毫升)\s*[×xX*]\s*\d+\s*[片粒袋]/gi,
];

/**
 * "0.25% x 2454" is what OCR makes of "0.25克 x 24片": a percent sign and a count cannot be a pack
 * strength, and the digits after the x are garbled too. Such a read is not spoken as a strength.
 */
export function isImplausibleStrength(value: string): boolean {
  return /^\s*\d+(?:[.,]\d+)?\s*%\s*[x×*]\s*\d+\s*(?:[片粒袋支包]|tablets?|capsules?)?\s*$/i.test(value);
}

/** True when any line of the read has a strength that looks like "0.25% x 2454". Used to decide on a second read. */
export function hasImplausibleStrength(text: string): boolean {
  return text
    .normalize('NFKC')
    .split('\n')
    .some((line) => /(?<![\d.,])\d+(?:[.,]\d+)?\s*%\s*[x×*]\s*\d+\s*(?:[片粒袋支包]|tablets?|capsules?)?\s*$/i.test(line));
}

export const UNCLEAR_STRENGTH = '读不清，请看包装 / unclear, check the pack';

export function extractDosages(text: string): string[] {
  const found: string[] = [];
  for (const pattern of DOSAGE_RES) {
    const re = new RegExp(pattern.source, pattern.flags);
    for (const match of text.matchAll(re)) {
      const words = /[A-Za-z]{3,}/.test(match[0]) && !/[一-龥]/.test(match[0]);
      const value = (words ? match[0].replace(/\s+/g, ' ').trim() : match[0].replace(/\s+/g, '')).replace(/^规格[:：]/, '');
      if (isImplausibleStrength(value)) continue;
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
