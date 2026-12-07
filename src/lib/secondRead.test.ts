import { describe, expect, it } from 'vitest';
import { analyzeLabel } from './analyze';
import { joinPasses } from './ocrPasses';
import { ppText } from './ppocr';
import { secondReadUpdate, wantsSecondRead } from './secondRead';

const TODAY = { year: 2026, month: 12, day: 7 };
const read = (text: string) => analyzeLabel(text, { today: TODAY, allergies: ['peanut', 'milk', 'egg', 'gluten'] });

describe('second reader follow-up', () => {
  it('speaks a stamp date the first reader missed', () => {
    const first = '复方甘草片\n规格：0.3g\n本 二 |';
    const second = '复方甘草片\n规格：0.3g\n有效期至：2026.12.10';
    const update = secondReadUpdate(read(first), read(joinPasses(first, second)), 'zh');
    expect(update).toMatch(/^第二遍识别补充：/);
    expect(update).toContain('7天内到期');
  });

  it('speaks a new allergen', () => {
    const first = '配料：白砂糖、可可粉';
    const update = secondReadUpdate(read(first), read(joinPasses(first, '配料：白砂糖、花生、可可粉')), 'en');
    expect(update).toContain('peanut');
  });

  it('warns when the two readers disagree on the date', () => {
    const first = '维生素C片\n有效期至：2026.12.03';
    const update = secondReadUpdate(read(first), read(joinPasses(first, '有效期至：2026.12.09')), 'zh');
    expect(update).toContain('两次读到的日期不一致');
  });

  it('stays quiet when nothing changed', () => {
    const first = '绿豆糕\n配料：绿豆、白砂糖\n保质期至：2027.01.10';
    expect(secondReadUpdate(read(first), read(joinPasses(first, '绿豆糕\n保质期至：2027.01.10')), 'zh')).toBeNull();
  });

  it('flattens esearch-ocr columns into lines', () => {
    expect(ppText({ columns: [{ parragraphs: [{ src: [{ text: '有效期至' }, { text: '2027.08' }] }] }, { parragraphs: [{ src: [{ text: 'EXP' }] }] }] })).toBe(
      '有效期至\n2027.08\nEXP',
    );
  });
});

describe('wantsSecondRead', () => {
  const at = (text: string) => analyzeLabel(text, { today: { year: 2026, month: 12, day: 7 }, allergies: [] });
  it('skips in low-memory mode and on a confidently dated English label', () => {
    const text = 'Oat biscuits\nBest before 2027.03.15';
    expect(wantsSecondRead(text, at(text), true)).toBe(false);
    expect(wantsSecondRead(text, at(text), false)).toBe(false);
  });
  it('runs for Chinese text, a missing date, or an empty read', () => {
    expect(wantsSecondRead('配料：小麦粉', at('配料：小麦粉'), false)).toBe(true);
    expect(wantsSecondRead('Oat biscuits', at('Oat biscuits'), false)).toBe(true);
    expect(wantsSecondRead('', at(''), false)).toBe(true);
  });
});
