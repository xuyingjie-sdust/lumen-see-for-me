import { describe, expect, it } from 'vitest';
import { analyzeLabel } from './analyze';
import { answerQuestion } from './qa';

const TODAY = { year: 2026, month: 12, day: 7 };
const read = (text: string) => analyzeLabel(text, { today: TODAY, allergies: [] });

describe('month-precision and European expiry dates', () => {
  it('reads EXP 2027/08 as valid through the end of August', () => {
    const result = read('Amoxicillin Capsules 500 mg\nEXP 2027/08');
    expect(result.expiry).toMatchObject({ precision: 'month', date: { year: 2027, month: 8, day: 31 }, status: 'ok' });
    expect(result.fields.find((f) => f.id === 'expiry')?.value).toBe('2027年8月底，未过期');
    expect(answerQuestion(result, 'when does it expire').en).toContain('the end of August 2027');
  });

  it('reads 08/2027, MAR 2027 and Best before end: NOV 2026', () => {
    expect(read('Paracetamol tablets\nEXP 08/2027').expiry?.date).toEqual({ year: 2027, month: 8, day: 31 });
    expect(read('Cereal\nBest before end: MAR 2027').expiry?.date).toEqual({ year: 2027, month: 3, day: 31 });
    const old = read('Cereal\nBest before end: NOV 2026');
    expect(old.expiry).toMatchObject({ status: 'expired', precision: 'month' });
    expect(old.speechZh).toContain('2026年11月底');
  });

  it('a month that is still running is not expired', () => {
    expect(read('Vitamin D 1000 IU capsules\nEXP 01/2027').expiry).toMatchObject({ status: 'ok', days: 55 });
  });

  it('reads dd.mm.yyyy after an expiry word', () => {
    expect(read('Best before 12.03.2027').expiry?.date).toEqual({ year: 2027, month: 3, day: 12 });
    expect(read('Mindestens haltbar bis 12.03.2025').expiry).toMatchObject({ status: 'expired', date: { year: 2025, month: 3, day: 12 } });
    expect(read('Use by 25/12/2026').expiry?.date).toEqual({ year: 2026, month: 12, day: 25 });
  });

  it('keeps refusing 10/12/2026 and says why', () => {
    const result = read('Ibuprofen\nEXP 10/12/2026');
    expect(result.expiry).toBeNull();
    expect(result.speechZh).toContain('歧义');
    expect(result.alerts).toEqual([]);
  });

  it('does not read a bare 12.03.2027 with no expiry word', () => {
    expect(read('Lot 12.03.2027').expiry).toBeNull();
  });
});

describe('month-only expiry in the current month', () => {
  it('is always due, because the day may have been cut off', () => {
    const result = read('复方甘草片\n规格：0.3g\n有效期至：2026.12');
    expect(result.expiry).toMatchObject({ status: 'soon', precision: 'month' });
    expect(result.alerts[0].id).toBe('soon');
    expect(result.speechZh).toContain('本月到期');
    expect(result.speechZh).not.toContain('7天内');
  });

  it('a past month is expired whatever the day was', () => {
    expect(read('复方甘草片\n有效期至：2025.11').expiry?.status).toBe('expired');
  });
});

describe('a one-digit day followed by a gap and junk', () => {
  it('is not confirmed', () => {
    const result = analyzeLabel('花生牛轧糖\n配料：花生\n保质期至 ， 2026.12.1    所\n', { today: TODAY, allergies: [] });
    expect(result.expiry).toBeNull();
    expect(result.speechZh).toMatch(/读不全|没读全/);
    expect(result.alerts.map((a) => a.id)).not.toContain('expired');
  });
});
