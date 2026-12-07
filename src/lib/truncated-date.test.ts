import { describe, expect, it } from 'vitest';
import { analyzeLabel } from './analyze';
import { findDateReads, findDates } from './dates';

const TODAY = { year: 2026, month: 12, day: 7 };
const read = (text: string) => analyzeLabel(text, { today: TODAY, allergies: ['peanut', 'milk', 'egg', 'gluten'] });

describe('a cut-off day is never spoken as a date', () => {
  it('marks a one-digit day at the end of a line as truncated', () => {
    expect(findDateReads('保质期至 : 2026.12.1\n')[0].truncated).toBe(true);
    expect(findDateReads('有效期至 : 2026.12.1“\n委')[0].truncated).toBe(true);
    expect(findDateReads('Best before 2026-12-1')[0].truncated).toBe(true);
    expect(findDateReads('2026.12.14\n')[0].truncated).toBe(false);
    expect(findDateReads('2026年12月1日')[0].truncated).toBe(false);
    expect(findDates('2026.12.1\n')).toEqual([]);
  });

  it('says the date may be incomplete instead of "expired"', () => {
    for (const text of [
      '花生牛轧糖\n配料 : 白砂糖、花生\n保质期至 : 2026.12.1\n',
      '对乙酰氨基酚片\n规格 : 0.5g\n有效期至 : 2026.12.1',
      'Egg Noodles\nIngredients: wheat flour, egg\nBest before 2026-12-1\n',
    ]) {
      const result = read(text);
      expect(result.expiry).toBeNull();
      expect(result.alerts.map((a) => a.id)).not.toContain('expired');
      expect(result.alerts[0].id).toBe('date-unconfirmed');
      expect(result.speechZh).toContain('日期可能读不全，请确认');
      expect(result.speechZh).not.toMatch(/过期|12月1日/);
    }
  });

  it('still reads a complete two-digit date', () => {
    const result = read('维生素C片\n有效期至 : 2026.12.10\n');
    expect(result.expiry?.date).toEqual({ year: 2026, month: 12, day: 10 });
    expect(result.alerts.map((a) => a.id)).toEqual(['soon']);
  });

  it('does not compute an expiry from a cut-off production date', () => {
    const result = read('饼干\n生产日期：2026.06.1\n保质期：12个月');
    expect(result.expiry).toBeNull();
    expect(result.speechZh).toContain('日期可能读不全');
  });
});
