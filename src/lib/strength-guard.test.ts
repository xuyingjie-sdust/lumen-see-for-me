import { describe, expect, it } from 'vitest';
import { analyzeLabel } from './analyze';
import { extractDosages, hasImplausibleStrength, isImplausibleStrength, UNCLEAR_STRENGTH } from './extract';

const TODAY = { year: 2026, month: 12, day: 12 };
const run = (text: string) => analyzeLabel(text, { today: TODAY, allergies: [] });
const spec = (text: string) => run(text).fields.find((field) => field.id === 'spec')?.value;

describe('implausible strength reads', () => {
  it('flags a percent sign multiplied by a count', () => {
    expect(isImplausibleStrength('0.25% x 2454')).toBe(true);
    expect(isImplausibleStrength('0.25%x24片')).toBe(true);
    expect(isImplausibleStrength('0.5 % × 30 tablets')).toBe(true);
  });

  it('keeps real strengths', () => {
    expect(isImplausibleStrength('0.25克 x 24片')).toBe(false);
    expect(isImplausibleStrength('0.25g×24片')).toBe(false);
    expect(isImplausibleStrength('5% x 20g')).toBe(false);
    expect(isImplausibleStrength('1% 软膏 15g')).toBe(false);
    expect(isImplausibleStrength('500 mg x 30 tablets')).toBe(false);
  });
});

describe('the demo medicine box OCR misread (0.25克 x 24片 read as 0.25% x 2454)', () => {
  const misread = '演示药盒\n品名: 安稳片\n规格: 0.25% x 2454\n用法用量: 一次2片,一日3次\n有效期至: 2026年12月15日\n演示专用不是真实药品';
  const clean = '演示药盒\n品名: 安稳片\n规格: 0.25克 X 24片\n用法用量: 一次2片，一日3次\n有效期至: 2026年12月15日\n演示专用不是真实药品';

  it('is not spoken as a strength', () => {
    const result = run(misread);
    expect(spec(misread)).toBe(UNCLEAR_STRENGTH);
    expect(result.speechZh).not.toContain('0.25%');
    expect(result.speechZh).toContain('读不清，请看包装');
  });

  it('does not leak into the dose fallback either', () => {
    expect(extractDosages('规格: 0.25% x 2454')).toEqual([]);
  });

  it('the clean read keeps 0.25克 x 24片', () => {
    expect(spec(clean)).toBe('0.25克 X 24片');
    expect(run(clean).speechZh).toContain('规格，0.25克 X 24片');
  });

  it('the expiry and dose still come through when the strength is unclear', () => {
    const result = run(misread);
    expect(result.expiry?.status).toBe('soon');
    expect(result.fields.find((field) => field.id === 'dose')?.value).toBe('一次2片,一日3次');
  });
});

describe('hasImplausibleStrength (decides on a second read)', () => {
  it('finds the misread on a strength line and on a bare line', () => {
    expect(hasImplausibleStrength('品名: 安稳片\n规格: 0.25% x 2454\n用法用量: 一次2片')).toBe(true);
    expect(hasImplausibleStrength('Strength 0.5% x 30')).toBe(true);
  });
  it('stays quiet on normal reads', () => {
    expect(hasImplausibleStrength('规格: 0.25克 X 24片')).toBe(false);
    expect(hasImplausibleStrength('Fat 3% x 2 servings of cheese')).toBe(false);
    expect(hasImplausibleStrength('')).toBe(false);
  });
});
