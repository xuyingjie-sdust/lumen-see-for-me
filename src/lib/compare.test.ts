import { describe, expect, it } from 'vitest';
import { compareMedicines, medicinesMentioned } from './compare';

describe('compareMedicines', () => {
  it('flags two boxes with the same name', () => {
    const report = compareMedicines(
      { title: '安稳片', normalizedText: '品名：安稳片', expiryText: '3天后到期' },
      { title: '安稳片', normalizedText: '品名：安稳片', expiryText: '已过期' },
    );
    expect(report.same).toBe(true);
    expect(report.speechZh).toContain('有效成分相同');
    expect(report.speechZh.indexOf('甲')).toBeLessThan(report.speechZh.indexOf('乙'));
  });

  it('flags two cold brands that share acetaminophen', () => {
    const report = compareMedicines(
      { title: '泰诺', normalizedText: '泰诺感冒片' },
      { title: '必理痛', normalizedText: '必理痛片' },
    );
    expect(report.same).toBe(true);
    expect(report.speechZh.startsWith('有效成分相同')).toBe(true);
  });

  it('matches a printed 成份 even when the product names differ', () => {
    const report = compareMedicines(
      { title: '安稳片', normalizedText: '成份：对乙酰氨基酚' },
      { title: '热退片', normalizedText: '成分：对乙酰氨基酚' },
    );
    expect(report.same).toBe(true);
    expect(report.ingredientA).toContain('对乙酰氨基酚');
  });

  it('says they are different drugs', () => {
    const report = compareMedicines(
      { title: '安稳片', normalizedText: '品名：安稳片' },
      { title: '清爽去屑洗发水', normalizedText: '品名：清爽去屑洗发水' },
    );
    expect(report.same).toBe(false);
    expect(report.speechZh).toContain('不是同一种');
  });

  it('does not treat a one-character note as a medicine', () => {
    expect(medicinesMentioned('品名：安稳片', '安稳片', ['片'])).toEqual([]);
    expect(medicinesMentioned('品名：安稳片', '安稳片', ['安稳片', '维生素C'])).toEqual(['安稳片']);
  });
});
