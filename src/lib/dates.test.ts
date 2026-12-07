import { describe, expect, it } from 'vitest';
import {
  addMonths,
  applyShelfLife,
  daysBetween,
  expiryStatus,
  parseShelfLife,
  parseSmallNumber,
} from './dates';
import { extractDosages, extractPrices, normalizeOcr } from './extract';

const TODAY = { year: 2026, month: 12, day: 7 };

describe('dates and shelf life', () => {
  it('adds calendar months and clamps the day', () => {
    expect(addMonths({ year: 2024, month: 1, day: 15 }, 12)).toEqual({ year: 2025, month: 1, day: 15 });
    expect(addMonths({ year: 2026, month: 12, day: 1 }, 36)).toEqual({ year: 2029, month: 12, day: 1 });
    expect(addMonths({ year: 2024, month: 1, day: 31 }, 1)).toEqual({ year: 2024, month: 2, day: 29 });
    expect(addMonths({ year: 2025, month: 1, day: 31 }, 1)).toEqual({ year: 2025, month: 2, day: 28 });
    expect(addMonths({ year: 2026, month: 11, day: 1 }, 12)).toEqual({ year: 2027, month: 11, day: 1 });
  });

  it('parses 保质期 in months, days, years, and Chinese numerals', () => {
    expect(parseShelfLife('保质期：12个月')).toMatchObject({ amount: 12, unit: 'month' });
    expect(parseShelfLife('保质期24个月')).toMatchObject({ amount: 24, unit: 'month' });
    expect(parseShelfLife('保质期：365天')).toMatchObject({ amount: 365, unit: 'day' });
    expect(parseShelfLife('保质期2年')).toMatchObject({ amount: 2, unit: 'year' });
    expect(parseShelfLife('保质期二十四个月')).toMatchObject({ amount: 24, unit: 'month' });
    expect(parseSmallNumber('十二')).toBe(12);
    expect(parseShelfLife('保质期见包装')).toBeNull();
  });

  it('computes expiry from 生产日期 plus 保质期', () => {
    const shelf = parseShelfLife('保质期：12个月');
    expect(shelf).not.toBeNull();
    expect(applyShelfLife({ year: 2024, month: 1, day: 15 }, shelf!)).toEqual({
      year: 2025,
      month: 1,
      day: 15,
    });
  });

  it('treats today through 7 days as soon, and the next day as ok', () => {
    expect(expiryStatus(TODAY, TODAY)).toBe('soon');
    expect(daysBetween({ year: 2026, month: 12, day: 10 }, TODAY)).toBe(3);
    expect(expiryStatus({ year: 2026, month: 12, day: 14 }, TODAY)).toBe('soon');
    expect(expiryStatus({ year: 2026, month: 12, day: 15 }, TODAY)).toBe('ok');
    expect(expiryStatus({ year: 2026, month: 12, day: 6 }, TODAY)).toBe('expired');
  });
});

describe('prices and dosages', () => {
  it('reads yuan prices and yen signs', () => {
    const text = ['美式咖啡 18元', '拿铁 22元', '花生摩卡 26元', '热牛奶 ¥16'].join('\n');
    expect(extractPrices(text)).toEqual([
      { name: '美式咖啡', amount: 18, raw: '美式咖啡 18元', currency: 'CNY' },
      { name: '拿铁', amount: 22, raw: '拿铁 22元', currency: 'CNY' },
      { name: '花生摩卡', amount: 26, raw: '花生摩卡 26元', currency: 'CNY' },
      { name: '热牛奶', amount: 16, raw: '热牛奶 ¥16', currency: 'CNY' },
    ]);
  });

  it('reads a dose and a pack size', () => {
    const text = '规格：0.25克 x 24片\n用法用量：一次2片，一日3次';
    expect(extractDosages(text)).toEqual(expect.arrayContaining(['0.25克x24片', '一次2片，一日3次']));
  });

  it('joins OCR spaces inside Chinese and dates', () => {
    expect(normalizeOcr('有 效 期 至 ： 2026 年 12 月 10 日')).toContain('有效期至');
    expect(normalizeOcr('有 效 期 至 ： 2026 年 12 月 10 日')).toContain('2026年12月10日');
  });
});
