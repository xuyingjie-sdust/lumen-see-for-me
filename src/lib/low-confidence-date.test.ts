import { describe, expect, it } from 'vitest';
import { analyzeLabel } from './analyze';
import { answerQuestion } from './qa';

const TODAY = { year: 2026, month: 12, day: 7 };
const read = (text: string) => analyzeLabel(text, { today: TODAY, allergies: ['peanut', 'milk', 'egg', 'gluten'] });

describe('a garbled expiry word gives a low-confidence date', () => {
  it('speaks 日期不确定 for one full date after a near-miss label on a food pack', () => {
    const result = read('绿豆糕\n配料：绿豆、白砂糖\n保质期圣 2026.12.01\n');
    expect(result.expiry).toMatchObject({ confidence: 'low', date: { year: 2026, month: 12, day: 1 } });
    expect(result.alerts[0].id).toBe('date-uncertain');
    expect(result.speechZh).toContain('日期不确定');
    expect(result.speechZh).not.toContain('过期');
    expect(result.alerts.map((a) => a.id)).not.toContain('expired');
  });

  it('accepts a label word broken by OCR junk on a medicine box', () => {
    const result = read('维生素C片\n规格：0.1g\n有效期至 a 2027.02.10\n');
    expect(result.expiry?.confidence).toBe('low');
    expect(result.speechZh).toContain('2027年2月10日');
  });

  it('answers the expiry question with the same caution', () => {
    const result = read('维生素C片\n规格：0.1g\n有效期至 a 2026.11.10\n');
    const answer = answerQuestion(result, '过期了吗');
    expect(JSON.stringify(answer)).toContain('日期不确定');
    expect(JSON.stringify(answer)).not.toContain('已经过期');
  });

  it('stays silent with two dates, a production word, a letter, or no label word', () => {
    expect(read('饼干\n配料：小麦粉\n保质期圣 2026.12.01\n2027.01.02').expiry).toBeNull();
    expect(read('饼干\n配料：小麦粉\n生产日翔 2026.12.01').expiry).toBeNull();
    expect(read('尊敬的用户\n截止日期 2026.12.01').expiry).toBeNull();
    expect(read('饼干\n配料：小麦粉\n多民 2026.12.01').expiry).toBeNull();
  });

  it('keeps a clean label at high confidence', () => {
    expect(read('维生素C片\n有效期至：2027.02.10').expiry?.confidence).toBe('high');
  });
});
