import { describe, expect, it } from 'vitest';
import { analyzeLabel } from './analyze';
import { medicineDemoCopy, medicineDemoExpiry, medicineDemoLines } from './sampleDates';
import { SAMPLES, sampleCopy } from './samples';

describe('demo medicine box follows the device date', () => {
  it.each([
    [{ year: 2026, month: 12, day: 12 }, { year: 2026, month: 12, day: 15 }],
    [{ year: 2027, month: 3, day: 30 }, { year: 2027, month: 4, day: 2 }],
    [{ year: 2028, month: 2, day: 27 }, { year: 2028, month: 3, day: 1 }],
    [{ year: 2026, month: 12, day: 30 }, { year: 2027, month: 1, day: 2 }],
  ])('expiry is today + 3 days (%j)', (today, expected) => {
    expect(medicineDemoExpiry(today)).toEqual(expected);
  });

  it('the printed lines carry the computed date and the readable strength', () => {
    const lines = medicineDemoLines({ year: 2030, month: 5, day: 9 });
    expect(lines).toContain('有效期至：2030年5月12日');
    expect(lines).toContain('规格：0.25克 x 24片');
  });

  it('the label and the analysed alert agree for any day', () => {
    for (const today of [{ year: 2026, month: 12, day: 12 }, { year: 2029, month: 1, day: 31 }, { year: 2031, month: 7, day: 4 }]) {
      const result = analyzeLabel(medicineDemoLines(today).join('\n'), { today, allergies: [] });
      expect(result.expiry).toMatchObject({ status: 'soon', days: 3 });
      expect(result.fields.find((field) => field.id === 'spec')?.value).toBe('0.25克 x 24片');
      const copy = sampleCopy(SAMPLES[0], 'zh', today);
      expect(copy.title).toBe('药盒，3天后到期');
      expect(medicineDemoCopy(today).hintZh).toContain(`${medicineDemoExpiry(today).year}年`);
    }
  });

  it('only the medicine box is drawn at click time', () => {
    expect(SAMPLES.filter((sample) => sample.dynamic).map((sample) => sample.id)).toEqual(['medicine-soon']);
  });
});
