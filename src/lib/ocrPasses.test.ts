import { describe, expect, it } from 'vitest';
import { ingredientChars, joinPasses, needsSparsePass } from './ocrPasses';

describe('second OCR pass only when the first read little ingredient text', () => {
  it('skips the second pass on a well-read ingredient panel', () => {
    const text = 'Ingredients: wheat flour, sugar, palm oil, cocoa powder, salt, emulsifier (soy lecithin)';
    expect(ingredientChars(text)).toBeGreaterThanOrEqual(30);
    expect(needsSparsePass(text)).toBe(false);
    expect(needsSparsePass('配料：小麦粉、白砂糖、植物油、鸡蛋、牛奶、食用盐、膨松剂、食用香精、乳化剂、大豆磷脂、可可粉、麦芽糊精')).toBe(false);
  });

  it('runs it when the ingredient section is short or the read is mostly noise', () => {
    expect(needsSparsePass('配料：小麦粉、糖\n\n营养成分表 每100g 能量 1800kJ 蛋白质 6g 脂肪 20g 碳水化合物 60g')).toBe(true);
    expect(needsSparsePass('Ingredients: oats\n\nNutrition per 100 g energy protein fat carbohydrate sugars fibre salt values')).toBe(true);
    expect(needsSparsePass('| 2 ， 本 =\n4 ES')).toBe(true);
  });

  it('joins the passes and drops an empty second read', () => {
    expect(joinPasses('a', 'b')).toBe('a\nb');
    expect(joinPasses('a', '  \n')).toBe('a');
  });
});
