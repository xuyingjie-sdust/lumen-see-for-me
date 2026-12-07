import { describe, expect, it } from 'vitest';
import { analyzeLabel } from './analyze';
import { answerQuestion } from './qa';
import { extractPrices } from './extract';

const TODAY = { year: 2026, month: 12, day: 7 };
const read = (text: string) => analyzeLabel(text, { today: TODAY, allergies: ['peanut', 'milk', 'egg', 'gluten'] });

describe('menu prices beyond yuan', () => {
  it('reads dollar, euro and pound prices before or after the number', () => {
    const prices = extractPrices('Burger $8.99\nPasta €12.50\nFish and chips £9\nCrêpe 6,50 €');
    expect(prices.map((p) => [p.name, p.amount, p.currency])).toEqual([
      ['Burger', 8.99, 'USD'],
      ['Pasta', 12.5, 'EUR'],
      ['Fish and chips', 9, 'GBP'],
      ['Crêpe', 6.5, 'EUR'],
    ]);
  });

  it('reads a trailing decimal price column and calls the page a menu', () => {
    const result = read('Caesar Salad ........ 9.50\nGrilled Salmon 18.00\nEspresso 2,80');
    expect(result.prices.map((p) => p.amount)).toEqual([9.5, 18, 2.8]);
    expect(result.kind).toBe('menu');
    expect(answerQuestion(result, 'how much').en).toContain('Grilled Salmon 18,');
  });

  it('does not read nutrition values as prices', () => {
    expect(extractPrices('Nutrition per 100g\nFat 3.50\nSalt 0.75')).toEqual([]);
    expect(extractPrices('Sugar 4.5 g 12.00')).toEqual([]);
  });

  it('speaks the currency', () => {
    expect(read('Burger $8.99\nFries $3.50').speechZh).toContain('Burger 8.99美元');
  });
});
