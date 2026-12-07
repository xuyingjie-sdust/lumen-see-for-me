export type CivilDate = { year: number; month: number; day: number };

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const CN_DIGITS: Record<string, number> = {
  零: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidDate(date: CivilDate): boolean {
  if (date.year < 1980 || date.year > 2100) return false;
  if (date.month < 1 || date.month > 12) return false;
  if (date.day < 1 || date.day > daysInMonth(date.year, date.month)) return false;
  return true;
}

export function compareDates(a: CivilDate, b: CivilDate): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

export function sameDate(a: CivilDate, b: CivilDate): boolean {
  return compareDates(a, b) === 0;
}

export function addDays(date: CivilDate, days: number): CivilDate {
  const utc = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: utc.getUTCFullYear(), month: utc.getUTCMonth() + 1, day: utc.getUTCDate() };
}

export function addMonths(date: CivilDate, months: number): CivilDate {
  const index = date.year * 12 + (date.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = index - year * 12 + 1;
  return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}

/** Positive when `target` is after `from`. */
export function daysBetween(target: CivilDate, from: CivilDate): number {
  const a = Date.UTC(target.year, target.month - 1, target.day);
  const b = Date.UTC(from.year, from.month - 1, from.day);
  return Math.round((a - b) / 86_400_000);
}

export type ExpiryStatus = 'expired' | 'soon' | 'ok';

export function expiryStatus(expiry: CivilDate, today: CivilDate): ExpiryStatus {
  const days = daysBetween(expiry, today);
  if (days < 0) return 'expired';
  if (days <= 7) return 'soon';
  return 'ok';
}

export function formatDate(date: CivilDate, lang: 'zh' | 'en'): string {
  if (lang === 'zh') return `${date.year}年${date.month}月${date.day}日`;
  return `${MONTHS[date.month - 1]} ${date.day}, ${date.year}`;
}

export function todayCivil(now = new Date()): CivilDate {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

export function parseSmallNumber(raw: string): number | null {
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw === '十') return 10;
  const ten = raw.indexOf('十');
  if (ten === -1) {
    return raw.length === 1 && raw in CN_DIGITS ? CN_DIGITS[raw] : null;
  }
  const left = raw.slice(0, ten);
  const right = raw.slice(ten + 1);
  const tens = left === '' ? 1 : CN_DIGITS[left];
  const ones = right === '' ? 0 : CN_DIGITS[right];
  if (tens === undefined || ones === undefined) return null;
  return tens * 10 + ones;
}

export type ShelfLife = { amount: number; unit: 'day' | 'month' | 'year'; raw: string };

const SHELF_RE = /保质期\s*[:：]?\s*(\d+|[零一二三四五六七八九十]{1,3})\s*(个月|月|天|日|年)/;

export function parseShelfLife(text: string): ShelfLife | null {
  const match = SHELF_RE.exec(text);
  if (!match) return null;
  const amount = parseSmallNumber(match[1]);
  if (amount === null || amount <= 0) return null;
  const token = match[2];
  const unit = token === '年' ? 'year' : token === '天' || token === '日' ? 'day' : 'month';
  const max = unit === 'day' ? 3660 : unit === 'year' ? 30 : 240;
  if (amount > max) return null;
  return { amount, unit, raw: match[0].replace(/\s+/g, '') };
}

export function applyShelfLife(production: CivilDate, shelf: ShelfLife): CivilDate {
  if (shelf.unit === 'day') return addDays(production, shelf.amount);
  if (shelf.unit === 'year') return addMonths(production, shelf.amount * 12);
  return addMonths(production, shelf.amount);
}

export function findDates(text: string): CivilDate[] {
  const found: CivilDate[] = [];
  const re = /(\d{4})\s*[年./-]\s*(\d{1,2})\s*[月./-]\s*(\d{1,2})\s*日?/g;
  for (const match of text.matchAll(re)) {
    const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
    if (isValidDate(date)) found.push(date);
  }
  return found;
}

export function parseDateAfter(text: string, index: number): CivilDate | null {
  const slice = text.slice(index, index + 40);
  const match = /^[\s:：]*(\d{4})\s*[年./-]\s*(\d{1,2})\s*[月./-]\s*(\d{1,2})\s*日?/.exec(slice);
  if (!match) return null;
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  return isValidDate(date) ? date : null;
}
