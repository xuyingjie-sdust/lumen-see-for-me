import { describe, expect, it } from 'vitest';
import { allergenIdsFromIngredients, ingredientKeys, matchIngredients, overlapWithMedicines, sharedIngredients } from './ingredients';

describe('OTC ingredient dictionary', () => {
  it('matches noisy Chinese and English names', () => {
    const noisy = matchIngredients('包装写着对乙酷氨基酚片');
    expect(noisy.some((hit) => hit.zh === '对乙酰氨基酚')).toBe(true);
    const brand = matchIngredients('芬必得胶囊');
    expect(brand.some((hit) => hit.zh === '布洛芬' || hit.via.includes('芬必得'))).toBe(true);
    const english = matchIngredients('contains acetamin0phen');
    expect(english.some((hit) => hit.zh === '对乙酰氨基酚')).toBe(true);
  });

  it('flags two cold brands that share acetaminophen', () => {
    const shared = sharedIngredients('泰诺感冒片', '必理痛');
    expect(shared.some((hit) => hit.zh === '对乙酰氨基酚')).toBe(true);
  });

  it('treats a combo cold tablet and a paracetamol brand as the same ingredient', () => {
    expect([...ingredientKeys('白加黑')].some((key) => ingredientKeys('泰诺').has(key))).toBe(true);
    expect(overlapWithMedicines('品名：白加黑', ['对乙酰氨基酚']).some((hit) => hit.zh === '对乙酰氨基酚')).toBe(true);
    expect(sharedIngredients('白加黑', '泰诺').length).toBeGreaterThan(0);
  });

  it('cross-checks a saved medicine by ingredient, not only by the printed brand', () => {
    const overlap = overlapWithMedicines('本次药盒品名：芬必得', ['布洛芬']);
    expect(overlap.some((hit) => hit.zh === '布洛芬')).toBe(true);
    expect(overlapWithMedicines('维生素C', ['氯雷他定'])).toEqual([]);
  });

  it('does not invent an allergen from a plain painkiller', () => {
    expect(allergenIdsFromIngredients('对乙酰氨基酚')).not.toContain('peanut');
  });
});
