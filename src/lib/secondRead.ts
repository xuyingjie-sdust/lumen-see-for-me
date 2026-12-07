import type { ReadResult } from './analyze';
import { formatExpiryDate } from './dates';

/**
 * Whether to run the PP-OCR second read: never in low-memory mode (Tesseract only); otherwise when the
 * photo has Chinese text, when no confident full expiry date was read (stamps, the expiry region), or
 * when the first read came back empty.
 */
export function wantsSecondRead(firstText: string, first: ReadResult, lowMemory: boolean): boolean {
  if (lowMemory) return false;
  if (first.couldNotRead || /[\u4e00-\u9fff]/.test(firstText)) return true;
  return !first.expiry || first.expiry.confidence === 'low' || first.expiry.precision === 'month';
}

const expiryKey = (read: ReadResult) =>
  read.expiry ? `${read.expiry.date.year}-${read.expiry.date.month}-${read.expiry.date.day}|${read.expiry.status}|${read.expiry.confidence}` : '';

/**
 * What to say after the second reader (PP-OCR) finished, or null when it added nothing.
 * Only new safety alerts, a newly read expiry, or a date the two readers disagree on are spoken.
 */
export function secondReadUpdate(first: ReadResult, second: ReadResult, lang: 'zh' | 'en'): string | null {
  const before = new Set(first.alerts.map((alert) => alert.id + (alert.id === 'allergen' ? alert.speechZh : '')));
  const added = second.alerts.filter((alert) => !before.has(alert.id + (alert.id === 'allergen' ? alert.speechZh : '')));
  const parts: string[] = [];
  if (first.expiry && !second.expiry) {
    parts.push(
      lang === 'zh'
        ? '两次读到的日期不一致，请以包装为准，找人确认。'
        : 'The two reads disagree on the date. Please have someone check the pack.',
    );
  }
  for (const alert of added) parts.push(lang === 'zh' ? alert.speechZh : alert.speechEn);
  if (second.expiry && expiryKey(first) !== expiryKey(second) && !added.some((alert) => /expired|soon|date-/.test(alert.id))) {
    const when = formatExpiryDate(second.expiry.date, second.expiry.precision, lang);
    parts.push(
      second.expiry.confidence === 'low'
        ? lang === 'zh'
          ? `日期不确定，可能是${when}。`
          : `Date uncertain, it may be ${when}.`
        : lang === 'zh'
          ? `到期日，${when}。`
          : `Expiry, ${when}.`,
    );
  }
  if (first.couldNotRead && !second.couldNotRead && !parts.length) {
    parts.push(lang === 'zh' ? second.speechZh : second.speechEn);
  }
  if (!parts.length) return null;
  return `${lang === 'zh' ? '第二遍识别补充：' : 'Second read: '}${parts.join(lang === 'zh' ? '' : ' ')}`;
}
