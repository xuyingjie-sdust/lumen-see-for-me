import { describe, expect, it } from 'vitest';
import { analyzeLabel } from './analyze';
import { foldTraditional } from './traditional';

const TODAY = { year: 2026, month: 12, day: 7 };
const read = (text: string) => analyzeLabel(text, { today: TODAY, allergies: ['peanut', 'milk', 'egg', 'gluten'] });

describe('traditional Chinese packs', () => {
  it('matches gluten and egg written in traditional characters', () => {
    const result = read('配料：小麥粉、雞蛋、牛奶、花生');
    expect(result.matchedAllergens.map((h) => h.id).sort()).toEqual(['egg', 'gluten', 'milk', 'peanut']);
  });

  it('reads traditional date labels', () => {
    expect(read('鳳梨酥\n配料：麵粉、奶油\n有效日期：2026.12.10').expiry?.date).toEqual({ year: 2026, month: 12, day: 10 });
    expect(read('餅乾\n製造日期：2026.01.10\n保質期：12個月').expiry).toMatchObject({ source: 'computed', date: { year: 2027, month: 1, day: 10 } });
    expect(read('賞味期限 2026.12.20\n原材料：小麥粉').expiry?.date).toEqual({ year: 2026, month: 12, day: 20 });
  });

  it('leaves simplified text unchanged', () => {
    const simplified = '配料：小麦粉、鸡蛋、牛奶。保质期12个月。生产日期见包装。';
    expect(foldTraditional(simplified)).toBe(simplified);
    expect(foldTraditional('蝦殼過敏')).toBe('虾壳过敏');
  });
});
