/**
 * Documented failures. Lumen would rather say "I cannot tell" than invent a date.
 *
 * 1. Handwriting, blur, glare, and curved bottles often produce garbage OCR.
 *    A short or empty read does not become an expiry. See the blurry demo image.
 * 2. A year with no month and day is not an expiry.
 * 3. Two dates with no 生产日期 / 有效期至 labels are not guessed.
 * 4. Day/month slash dates such as 10/12/2026 are ambiguous, so they are ignored.
 * 5. Two printed expiry dates that disagree stop the judgment.
 * 6. 乳酸菌 contains 乳 but is not milk. 拿铁 is not assumed to contain milk.
 * 7. A deadline inside a letter is not a shelf life. Covered in analyze.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { analyzeLabel } from './analyze';
import { findAllergens } from './allergens';

const TODAY = { year: 2026, month: 12, day: 7 };

function read(text: string) {
  return analyzeLabel(text, { today: TODAY, allergies: ['peanut', 'milk', 'egg', 'gluten'] });
}

describe('documented failure cases', () => {
  it('does not invent an expiry when OCR returns almost nothing', () => {
    const result = read('x7 #');
    expect(result.couldNotRead).toBe(true);
    expect(result.expiry).toBeNull();
    expect(result.alerts).toEqual([]);
    expect(result.speechZh).toContain('不会猜测');
  });

  it('does not treat a partial production date as expired', () => {
    const result = read('品名：软膏\n生产日期：2024年');
    expect(result.expiry).toBeNull();
    expect(result.speechZh).not.toContain('已经过期');
  });

  it('does not choose between two unlabeled dates', () => {
    const result = read('2024年01月01日\n2026年06月01日');
    expect(result.expiry).toBeNull();
    expect(result.notes.some((note) => note.zh.includes('没有标明'))).toBe(true);
    expect(result.alerts).toEqual([]);
  });

  it('refuses an ambiguous month/day slash date', () => {
    const result = read('EXP 10/12/2026');
    expect(result.expiry).toBeNull();
  });

  it('stops when two printed expiry dates disagree', () => {
    const result = read('有效期至：2026年01月01日\n有效期至：2027年06月01日');
    expect(result.expiry).toBeNull();
    expect(result.notes.some((note) => note.zh.includes('多个不一样'))).toBe(true);
  });

  it('does not flag 乳酸菌 as milk or infer milk in 拿铁', () => {
    expect(findAllergens('本品含乳酸菌')).toEqual([]);
    expect(read('拿铁 22元\n美式咖啡 18元').matchedAllergens).toEqual([]);
  });
});
