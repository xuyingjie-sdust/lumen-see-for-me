import { ALLERGENS, findAllergens, type AllergenHit } from './allergens';
import { allergenIdsFromIngredients, matchIngredients } from './ingredients';
import {
  applyShelfLife,
  daysBetween,
  expiryStatus,
  findDateReads,
  findDates,
  formatDate,
  formatExpiryDate,
  parseDateReadAfter,
  parseExpiryAfter,
  parseShelfLife,
  sameDate,
  type CivilDate,
  type ExpiryStatus,
  type ShelfLife,
} from './dates';
import { ingredientOverlap, medicinesMentioned } from './compare';
import { levenshtein, normalizeToken } from './fuzzy';
import { foldTraditional } from './traditional';
import {
  extractDosages,
  extractHazards,
  extractPrices,
  extractStrengths,
  priceText,
  hasMedicineCue,
  isImplausibleStrength,
  looksLikeFoodPanel,
  UNCLEAR_STRENGTH,
  normalizeOcr,
  signalCount,
  type Hazard,
  type Price,
} from './extract';

export type DocKind = 'medicine' | 'nutrition' | 'menu' | 'sign' | 'letter' | 'product' | 'unknown';

export type Field = { id: string; labelZh: string; labelEn: string; value: string };

export type SafetyAlert = {
  id: string;
  severity: 'critical' | 'warning';
  titleZh: string;
  titleEn: string;
  speechZh: string;
  speechEn: string;
};

export type Note = { zh: string; en: string };

export type ExpiryInfo = {
  date: CivilDate;
  status: ExpiryStatus;
  days: number;
  source: 'explicit' | 'computed';
  /** 'month': the pack printed only a month (EXP 2027/08); date is that month's last day. */
  precision: 'day' | 'month';
  /** 'low': the label word was garbled, so the date is spoken as uncertain and never as expired. */
  confidence: 'high' | 'low';
  production?: CivilDate;
  shelfText?: string;
};

export type ReadResult = {
  couldNotRead: boolean;
  kind: DocKind;
  title: string | null;
  fields: Field[];
  alerts: SafetyAlert[];
  notes: Note[];
  disclaimerZh: string | null;
  disclaimerEn: string | null;
  expiry: ExpiryInfo | null;
  presentAllergens: AllergenHit[];
  matchedAllergens: AllergenHit[];
  prices: Price[];
  dosages: string[];
  hazards: Hazard[];
  paragraphs: string[];
  speechZh: string;
  speechEn: string;
  speechFullZh: string;
  speechFullEn: string;
  normalizedText: string;
};

const EXPIRY_LABEL =
  /(?:有效期至|有效期到|有效日期|有效期限|失效日期|到期日期|到期日|保质期至|保存期限至|保存期限|赏味期限|最佳食用日期|最佳使用日期|BEST BEFORE END|BEST BEFORE|MINDESTENS HALTBAR BIS|EXP(?:IRY)?\.?\s*DATE|EXPIRY|EXPIRES|EXP\.?|USE BY|USE BEFORE)\s*[:：]?/gi;
const PRODUCTION_LABEL = /(?:生产日期|出厂日期|制造日期)\s*[:：]?/g;
const BOILER = /合成演示|不是真实|演示专用|LUMEN|SYNTHETIC/i;

const DISCLAIMER = {
  zh: '这不是用药建议。请以包装原文为准，并咨询药师或医生。',
  en: 'This is not medical advice. Use the package text, and check with a pharmacist or doctor.',
};

function uniqueDates(dates: CivilDate[]): CivilDate[] {
  const out: CivilDate[] = [];
  for (const date of dates) {
    if (!out.some((item) => sameDate(item, date))) out.push(date);
  }
  return out;
}

function labeledDates(
  text: string,
  label: RegExp,
): { dates: CivilDate[]; broken: boolean; truncated: boolean } {
  const dates: CivilDate[] = [];
  let broken = false;
  let truncated = false;
  const re = new RegExp(label.source, label.flags);
  for (const match of text.matchAll(re)) {
    const start = match.index ?? 0;
    const read = parseDateReadAfter(text, start + match[0].length);
    if (read && !read.truncated) dates.push(read.date);
    else if (read) truncated = true;
    else broken = true;
  }
  return { dates: uniqueDates(dates), broken, truncated };
}

const LOW_CONFIDENCE_KINDS = new Set<DocKind>(['medicine', 'nutrition', 'product']);
const EXPIRY_WORDS = ['有效期至', '有效期到', '失效日期', '到期日期', '保质期至', 'expiry', 'expires', 'bestbefore', 'useby'];
const PRODUCTION_WORDS = ['生产日期', '出厂日期', '制造日期'];

function nearWord(prefix: string, words: string[]): boolean {
  const hay = prefix.normalize('NFKC').toLowerCase().replace(/[\s:：.]/g, '');
  for (const word of words) {
    for (let size = word.length - 1; size <= word.length + 1; size += 1) {
      for (let i = 0; i + size <= hay.length; i += 1) {
        if (levenshtein(hay.slice(i, i + size), word) <= 1) return true;
      }
    }
  }
  return false;
}

/**
 * Exactly one full date, and the text in front of it on its line is one edit away from an
 * expiry word (OCR garbled 保质期至 or Best before). The date is spoken as uncertain.
 */
function lowConfidenceExpiry(text: string): CivilDate | null {
  const reads = findDateReads(text);
  if (reads.some((read) => read.truncated)) return null;
  const dates = uniqueDates(reads.map((read) => read.date));
  if (dates.length !== 1) return null;
  for (const read of reads) {
    const lineStart = text.lastIndexOf('\n', read.index - 1) + 1;
    const prefix = text.slice(lineStart, read.index);
    if (nearWord(prefix, PRODUCTION_WORDS)) return null;
    if (/\bexp\b/i.test(prefix) || nearWord(prefix, EXPIRY_WORDS)) return read.date;
  }
  return null;
}

const dateKey = (date: CivilDate) => `${date.year}-${date.month}-${date.day}`;

function labeledExpiry(text: string): {
  dates: CivilDate[];
  monthKeys: Set<string>;
  broken: boolean;
  truncated: boolean;
  ambiguous: boolean;
} {
  const dates: CivilDate[] = [];
  const monthKeys = new Set<string>();
  let broken = false;
  let truncated = false;
  let ambiguous = false;
  const re = new RegExp(EXPIRY_LABEL.source, EXPIRY_LABEL.flags);
  for (const match of text.matchAll(re)) {
    const read = parseExpiryAfter(text, (match.index ?? 0) + match[0].length);
    if (!read) broken = true;
    else if (read.kind === 'ambiguous') ambiguous = true;
    else if (read.kind === 'day' && read.truncated) truncated = true;
    else {
      dates.push(read.date);
      if (read.kind === 'month') monthKeys.add(dateKey(read.date));
    }
  }
  return { dates: uniqueDates(dates), monthKeys, broken, truncated, ambiguous };
}

const UNCONFIRMED_DATE = {
  zh: '日期可能读不全，请确认。',
  en: 'The date may be cut off. Please check it.',
};

/** Drug-list names that are also food additives or nutrients; printed on food, they say nothing about medicine. */
const FOOD_ALSO =
  /vitamin|calci|iron|zinc|magnes|potass|sodium|niacin|ribofla|thiamin|folic|omega|glycer|dextrose|glucose|urea|bacillus|lactobac|carboxymethyl|citric|ascorb|维生素|钙|铁|锌|镁|钾|钠|叶酸|葡萄糖|益生菌/i;

function classify(text: string, prices: Price[], knownDrug: boolean, anyDrugName: boolean): DocKind {
  if (/用法用量|药品|药盒|国药准字|片剂|胶囊|软膏|非处方/.test(text) || /一次\d+[片粒].*一日\d+次/.test(text)) {
    return 'medicine';
  }
  if (/配料|营养成分|过敏原/.test(text)) return 'nutrition';
  if (hasMedicineCue(text, knownDrug)) return 'medicine';
  if (!looksLikeFoodPanel(text)) {
    // Chinese box words; a nutrient-type name (维生素C) needs the stronger 规格/用法 words
    if (knownDrug && /片剂|[^薯脆]片\s*$|胶囊|颗粒|口服液|规格|用法/m.test(text)) return 'medicine';
    if (anyDrugName && /规格|用法用量|片剂/.test(text)) return 'medicine';
  }
  if (/尊敬的|此致|第一段|敬礼/.test(text)) return 'letter';
  if (/公交|开往|首班|末班/.test(text)) return 'sign';
  if (prices.length >= 2 || /菜单/.test(text)) return 'menu';
  if (/净含量|品牌|洗发水|毫升/.test(text)) return 'product';
  return 'unknown';
}

function lineValue(text: string, label: string): string | null {
  const match = new RegExp(`${label}\\s*[:：]\\s*([^\\n]+)`).exec(text);
  return match ? match[1].trim() : null;
}

function wrappedValue(text: string, label: string): string | null {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => new RegExp(`^\\s*${label}\\s*[:：]`).test(line));
  if (start < 0) return lineValue(text, label);
  const first = lines[start].replace(new RegExp(`^\\s*${label}\\s*[:：]\\s*`), '').trim();
  const parts = [first];
  for (let i = start + 1; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || BOILER.test(trimmed)) break;
    if (/^(品名|品牌|规格|用法|生产日期|保质期|有效期|过敏原|净含量|存放|第一段|第二段|此致)/.test(trimmed)) {
      break;
    }
    parts.push(trimmed);
  }
  const value = parts.join('');
  return value || null;
}

function titleFrom(text: string): string | null {
  const named = lineValue(text, '品名');
  if (named) return named;
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || BOILER.test(trimmed)) continue;
    if (/生产日期|有效期|保质期|配料|用法|规格|过敏原|净含量|品牌/.test(trimmed)) continue;
    if (trimmed.length <= 24) return trimmed;
  }
  return null;
}

function paragraphsOf(text: string): string[] {
  const marked = text
    .split(/(?=第[一二三四五六七八九十\d]+段)/)
    .map((part) => part.trim())
    .filter((part) => /^第[一二三四五六七八九十\d]+段/.test(part));
  if (marked.length >= 1) return marked;
  const blocks = text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter((part) => part && !BOILER.test(part));
  return blocks;
}

function shelfPhrase(shelf: ShelfLife): string {
  const unit = shelf.unit === 'year' ? '年' : shelf.unit === 'day' ? '天' : '个月';
  return `${shelf.amount}${unit}`;
}

function expiryCopy(expiry: ExpiryInfo): { titleZh: string; titleEn: string; speechZh: string; speechEn: string } {
  const whenZh = formatExpiryDate(expiry.date, expiry.precision, 'zh');
  const whenEn = formatExpiryDate(expiry.date, expiry.precision, 'en');
  const sourceZh =
    expiry.source === 'computed' && expiry.production
      ? `这是用生产日期${formatDate(expiry.production, 'zh')}加上保质期${expiry.shelfText}推算的，不是包装上单独印的到期日。`
      : '这是包装上印的到期日。';
  const sourceEn =
    expiry.source === 'computed' && expiry.production
      ? `Computed from a production date of ${formatDate(expiry.production, 'en')} plus ${expiry.shelfText} of shelf life. The package did not print this expiry by itself.`
      : 'This is the expiry printed on the package.';

  if (expiry.precision === 'month' && expiry.days >= 0) {
    return {
      titleZh: '本月到期',
      titleEn: 'Expires this month',
      speechZh: `本月到期。包装只印了月份，到期是${whenZh}。请尽快确认。`,
      speechEn: `This expires this month. The pack prints only the month: ${whenEn}. Please check soon.`,
    };
  }
  if (expiry.days < 0) {
    return {
      titleZh: '已过期',
      titleEn: 'Expired',
      speechZh: `已经过期。到期日是${whenZh}。${sourceZh}`,
      speechEn: `This is already expired. The expiry date is ${whenEn}. ${sourceEn}`,
    };
  }
  if (expiry.days === 0) {
    return {
      titleZh: '今天到期',
      titleEn: 'Expires today',
      speechZh: `今天到期。到期日是${whenZh}。${sourceZh}`,
      speechEn: `This expires today, ${whenEn}. ${sourceEn}`,
    };
  }
  if (expiry.days === 1) {
    return {
      titleZh: '明天到期',
      titleEn: 'Expires tomorrow',
      speechZh: `明天到期，属于7天内。到期日是${whenZh}。${sourceZh}`,
      speechEn: `This expires tomorrow, ${whenEn}, which is within 7 days. ${sourceEn}`,
    };
  }
  return {
    titleZh: `${expiry.days}天后到期`,
    titleEn: `Expires in ${expiry.days} days`,
    speechZh: `将在7天内到期。到期日是${whenZh}，距离今天还有${expiry.days}天。${sourceZh}`,
    speechEn: `This expires within 7 days. The expiry date is ${whenEn}, ${expiry.days} days from today. ${sourceEn}`,
  };
}

function joinSpeech(parts: string[]): string {
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => (/[。！？.!?]$/.test(part) ? part : `${part}。`))
    .join('');
}

function unreadable(): ReadResult {
  const speechZh =
    '没有识别到可靠文字。弯曲、反光、模糊或手写的标签经常读不准。我不会猜测日期，也不会判断是否过期。';
  const speechEn =
    'I could not read reliable text. Curved, blurry, glossy, or handwritten labels often fail. I will not guess a date or whether it is expired.';
  return {
    couldNotRead: true,
    kind: 'unknown',
    title: null,
    fields: [],
    alerts: [],
    notes: [
      {
        zh: '这是已知的失败情况：看不清时宁可说读不到，也不编一个日期。',
        en: 'Known failure: when the text is unclear, Lumen reports that instead of inventing a date.',
      },
    ],
    disclaimerZh: null,
    disclaimerEn: null,
    expiry: null,
    presentAllergens: [],
    matchedAllergens: [],
    prices: [],
    dosages: [],
    hazards: [],
    paragraphs: [],
    speechZh,
    speechEn,
    speechFullZh: speechZh,
    speechFullEn: speechEn,
    normalizedText: '',
  };
}

export function analyzeLabel(
  raw: string,
  options: { today: CivilDate; allergies: string[]; medicines?: string[] },
): ReadResult {
  const text = foldTraditional(normalizeOcr(raw));
  if (signalCount(text) < 4) {
    const empty = unreadable();
    empty.normalizedText = text;
    return empty;
  }

  const explicit = labeledExpiry(text);
  const production = labeledDates(text, PRODUCTION_LABEL);
  const shelf = parseShelfLife(text);
  const notes: Note[] = [];

  let expiry: ExpiryInfo | null = null;
  // A cut-off date is never spoken and never turned into "expired".
  const unconfirmed = explicit.truncated || (production.truncated && !explicit.dates.length);
  if (unconfirmed) {
    // no expiry: the date may be cut off
  } else if (explicit.dates.length > 1) {
    notes.push({
      zh: '读到多个不一样的到期日。我无法判断该用哪一个，所以不判断是否过期。',
      en: 'I read more than one expiry date and they disagree, so I will not decide whether it is expired.',
    });
  } else if (explicit.dates.length === 1) {
    const date = explicit.dates[0];
    const month = explicit.monthKeys.has(dateKey(date));
    // A month-only expiry in the current month may be a cut-off day, so it is always "due".
    const thisMonth = month && date.year === options.today.year && date.month === options.today.month;
    expiry = {
      date,
      status: thisMonth ? 'soon' : expiryStatus(date, options.today),
      days: daysBetween(date, options.today),
      source: 'explicit',
      confidence: 'high',
      precision: explicit.monthKeys.has(dateKey(date)) ? 'month' : 'day',
    };
    if (production.dates.length === 1 && shelf) {
      const computed = applyShelfLife(production.dates[0], shelf);
      if (!sameDate(computed, date)) {
        notes.push({
          zh: `印着的到期日和按生产日期加保质期推算的${formatDate(computed, 'zh')}不一致。我采用印着的到期日。`,
          en: `The printed expiry disagrees with the date computed from production plus shelf life (${formatDate(computed, 'en')}). I use the printed expiry.`,
        });
      }
    }
  } else if (production.dates.length > 1) {
    notes.push({
      zh: '读到多个生产日期。我不用它们推算到期日。',
      en: 'I read more than one production date, so I will not compute an expiry.',
    });
  } else if (production.dates.length === 1 && shelf) {
    const date = applyShelfLife(production.dates[0], shelf);
    expiry = {
      date,
      status: expiryStatus(date, options.today),
      days: daysBetween(date, options.today),
      source: 'computed',
      confidence: 'high',
      precision: 'day',
      production: production.dates[0],
      shelfText: shelfPhrase(shelf),
    };
  } else if (explicit.ambiguous) {
    notes.push({
      zh: '到期日写法有歧义，分不清日和月，我不判断是否过期。',
      en: 'The expiry date is ambiguous between day and month, so I will not decide whether it is expired.',
    });
  } else if (explicit.broken) {
    notes.push({
      zh: '看到了有效期字样，但日期没读全。我不判断是否过期。',
      en: 'I saw an expiry label, but the date was incomplete. I will not decide whether it is expired.',
    });
  }

  const used = [...explicit.dates, ...production.dates, ...(expiry ? [expiry.date] : [])];
  const loose = findDates(text).filter((date) => !used.some((item) => sameDate(item, date)));

  const presentAllergens = findAllergens(text);
  const seenAllergens = new Set(presentAllergens.map((hit) => hit.id));
  for (const id of allergenIdsFromIngredients(text)) {
    if (seenAllergens.has(id)) continue;
    const item = ALLERGENS.find((allergen) => allergen.id === id);
    if (!item) continue;
    seenAllergens.add(id);
    presentAllergens.push({ id, zh: item.zh, en: item.en, evidence: item.zh });
  }
  const matchedAllergens = presentAllergens.filter((hit) => options.allergies.includes(hit.id));
  const prices = extractPrices(text);
  const dosages = extractDosages(text);
  const hazards = extractHazards(text);
  const compactText = normalizeToken(text);
  // a drug name printed in full, not a fuzzy OCR near-miss
  const printedDrugs = matchIngredients(text).filter((hit) => compactText.includes(normalizeToken(hit.via)));
  const knownDrug = printedDrugs.some((hit) => hit.via.length >= 4 && !FOOD_ALSO.test(hit.via));
  const kind = classify(text, prices, knownDrug, printedDrugs.length > 0);
  const title = titleFrom(text);
  const paragraphs = paragraphsOf(text);

  if (!expiry && !unconfirmed && !explicit.ambiguous && !explicit.dates.length && !production.dates.length && LOW_CONFIDENCE_KINDS.has(kind)) {
    const guess = lowConfidenceExpiry(text);
    if (guess) {
      expiry = {
        date: guess,
        status: expiryStatus(guess, options.today),
        days: daysBetween(guess, options.today),
        source: 'explicit',
        confidence: 'low',
        precision: 'day',
      };
      const at = notes.findIndex((note) => note.zh.includes('日期没读全'));
      if (at >= 0) notes.splice(at, 1);
    }
  }

  if (!expiry && loose.length > 0) {
    notes.push(
      kind === 'letter' || kind === 'sign' || kind === 'menu'
        ? {
            zh: '文中有日期，但这不是商品保质期，我不判断过期。',
            en: 'There is a date in the text. It is not a product shelf life, so I do not treat it as an expiry.',
          }
        : {
            zh: '看到日期，但没有标明是生产日期还是到期日，所以我不判断是否过期。',
            en: 'I saw a date, but it was not labeled as production or expiry, so I will not decide whether it is expired.',
          },
    );
  }

  const alerts: SafetyAlert[] = [];
  if (expiry && expiry.confidence === 'low') {
    alerts.push({
      id: 'date-uncertain',
      severity: 'warning',
      titleZh: '日期不确定',
      titleEn: 'Date uncertain',
      speechZh: `日期不确定。读到的可能是${formatDate(expiry.date, 'zh')}，请找人确认。`,
      speechEn: `Date uncertain. It may say ${formatDate(expiry.date, 'en')}. Please have someone check.`,
    });
  }
  if (unconfirmed) {
    alerts.push({
      id: 'date-unconfirmed',
      severity: 'warning',
      titleZh: '日期未确认',
      titleEn: 'Date not confirmed',
      speechZh: UNCONFIRMED_DATE.zh,
      speechEn: UNCONFIRMED_DATE.en,
    });
  }
  if (expiry && expiry.confidence === 'high' && expiry.status !== 'ok') {
    const copy = expiryCopy(expiry);
    alerts.push({
      id: expiry.status,
      severity: 'critical',
      titleZh: copy.titleZh,
      titleEn: copy.titleEn,
      speechZh: copy.speechZh,
      speechEn: copy.speechEn,
    });
  }
  if (matchedAllergens.length > 0) {
    const zhNames = matchedAllergens.map((hit) => hit.zh).join('、');
    const enNames = matchedAllergens.map((hit) => hit.en).join(', ');
    alerts.push({
      id: 'allergen',
      severity: 'critical',
      titleZh: '过敏原',
      titleEn: 'Allergen',
      speechZh: `过敏原。${zhNames}。`,
      speechEn: `Allergen. ${enNames}.`,
    });
  }
  for (const hazard of hazards) {
    alerts.push({
      id: `hazard-${hazard.zh}`,
      severity: 'warning',
      titleZh: hazard.zh,
      titleEn: hazard.en,
      speechZh: `环境提醒。文字里有「${hazard.zh}」。`,
      speechEn: `Surroundings. The text says ${hazard.en}.`,
    });
  }
  const taking = medicinesMentioned(text, title, options.medicines ?? []);
  if (taking.length) {
    alerts.push({
      id: 'taking',
      severity: 'critical',
      titleZh: '在用药',
      titleEn: 'Current medicine',
      speechZh: `在用药${taking.join('、')}。`,
      speechEn: `Matches a medicine you listed: ${taking.join(', ')}.`,
    });
  }
  const overlap = ingredientOverlap(text, title, options.medicines ?? []);
  if (overlap.length) {
    alerts.push({
      id: 'same-ingredient',
      severity: 'critical',
      titleZh: '有效成分相同',
      titleEn: 'Same ingredient',
      speechZh: `有效成分相同。${overlap.join('、')}。`,
      speechEn: `Same active ingredient. ${overlap.join(', ')}.`,
    });
  }
  const rank = (id: string) => (id === 'expired' || id === 'soon' || id === 'date-unconfirmed' || id === 'date-uncertain' ? 0 : id === 'allergen' ? 1 : id === 'taking' ? 2 : id === 'same-ingredient' ? 3 : 4);
  alerts.sort((a, b) => rank(a.id) - rank(b.id));

  const fields: Field[] = [];
  const push = (id: string, labelZh: string, labelEn: string, value: string | null) => {
    if (value) fields.push({ id, labelZh, labelEn, value });
  };
  push('dose', '用法用量', 'Dose', lineValue(text, '用法用量') ?? (dosages[0] ?? null));
  push('title', '名称', 'Name', title);
  push('brand', '品牌', 'Brand', lineValue(text, '品牌'));
  const strengths = kind === 'medicine' ? extractStrengths(text) : [];
  const printedSpec = lineValue(text, '规格');
  const spec = printedSpec !== null && isImplausibleStrength(printedSpec) ? UNCLEAR_STRENGTH : (printedSpec ?? (strengths.length ? strengths.join('，') : null));
  push('spec', '规格', 'Strength', spec);
  push('net', '净含量', 'Amount', lineValue(text, '净含量'));
  push('ingredients', '配料', 'Ingredients', wrappedValue(text, '配料'));
  if (production.dates[0]) push('production', '生产日期', 'Production date', formatDate(production.dates[0], 'zh'));
  if (shelf) push('shelf', '保质期', 'Shelf life', shelfPhrase(shelf));
  if (expiry && expiry.confidence === 'low') {
    push('expiry', '到期日', 'Expiry', `${formatDate(expiry.date, 'zh')}，日期不确定`);
  } else if (expiry) {
    const statusZh =
      expiry.status === 'expired' ? '已过期' : expiry.status === 'soon' ? (expiry.precision === 'month' ? '本月到期' : '7天内到期') : '未过期';
    push('expiry', '到期日', 'Expiry', `${formatExpiryDate(expiry.date, expiry.precision, 'zh')}，${statusZh}`);
  }
  if (presentAllergens.length) {
    push('allergens', '读到的过敏原词', 'Allergen words read', presentAllergens.map((hit) => hit.zh).join('、'));
  }
  prices.forEach((price, index) => {
    fields.push({
      id: `price-${index}`,
      labelZh: '价格',
      labelEn: 'Price',
      value: `${price.name} ${priceText(price, 'zh')}`,
    });
  });
  if (kind === 'sign' || kind === 'letter') {
    paragraphs.forEach((paragraph, index) => {
      fields.push({ id: `p-${index}`, labelZh: `第${index + 1}段`, labelEn: `Paragraph ${index + 1}`, value: paragraph });
    });
  }

  const disclaimer = kind === 'medicine';
  const speechZh = buildSpeech('zh', { kind, title, alerts, fields, notes, expiry, full: false });
  const speechEn = buildSpeech('en', { kind, title, alerts, fields, notes, expiry, full: false });
  const speechFullZh = buildSpeech('zh', { kind, title, alerts, fields, notes, expiry, full: true });
  const speechFullEn = buildSpeech('en', { kind, title, alerts, fields, notes, expiry, full: true });

  return {
    couldNotRead: false,
    kind,
    title,
    fields,
    alerts,
    notes,
    disclaimerZh: disclaimer ? DISCLAIMER.zh : null,
    disclaimerEn: disclaimer ? DISCLAIMER.en : null,
    expiry,
    presentAllergens,
    matchedAllergens,
    prices,
    dosages,
    hazards,
    paragraphs,
    speechZh,
    speechEn,
    speechFullZh,
    speechFullEn,
    normalizedText: text,
  };
}

function buildSpeech(
  lang: 'zh' | 'en',
  input: {
    kind: DocKind;
    title: string | null;
    alerts: SafetyAlert[];
    fields: Field[];
    notes: Note[];
    expiry: ExpiryInfo | null;
    full: boolean;
  },
): string {
  const parts: string[] = [];
  if (input.alerts.length) {
    parts.push(lang === 'zh' ? '安全提醒。' : 'Safety alert.');
    input.alerts.forEach((alert) => {
      parts.push(lang === 'zh' ? alert.speechZh : alert.speechEn);
    });
  }
  if (input.title) parts.push(lang === 'zh' ? `名称，${input.title}` : `Name, ${input.title}`);
  const spec = input.kind === 'medicine' ? input.fields.find((field) => field.id === 'spec') : undefined;
  if (spec) parts.push(`${lang === 'zh' ? spec.labelZh : spec.labelEn}，${spec.value}`);
  const dose = input.fields.find((field) => field.id === 'dose');
  if (dose) parts.push(`${lang === 'zh' ? dose.labelZh : dose.labelEn}，${dose.value}`);
  const expiryField = input.fields.find((field) => field.id === 'expiry');
  if (expiryField && input.expiry?.confidence !== 'low') parts.push(`${lang === 'zh' ? expiryField.labelZh : expiryField.labelEn}，${expiryField.value}`);
  for (const field of input.fields) {
    if (!field.id.startsWith('price-') && !field.id.startsWith('p-')) continue;
    if (field.id.startsWith('p-') && input.kind !== 'letter' && input.kind !== 'sign') continue;
    const label = lang === 'zh' ? field.labelZh : field.labelEn;
    parts.push(`${label}，${field.value}`);
  }
  if (!input.expiry) {
    const dateNote = input.notes.find((note) => note.zh.includes('日期') || note.zh.includes('到期'));
    if (dateNote) parts.push(lang === 'zh' ? dateNote.zh : dateNote.en);
  }
  if (input.kind === 'medicine') {
    parts.push(input.full ? (lang === 'zh' ? DISCLAIMER.zh : DISCLAIMER.en) : lang === 'zh' ? '请遵医嘱。' : 'Follow a clinician.');
  }
  return joinSpeech(parts);
}
