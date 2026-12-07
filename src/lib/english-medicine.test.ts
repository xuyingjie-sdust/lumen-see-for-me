import { describe, expect, it } from 'vitest';
import { analyzeLabel } from './analyze';
import { extractStrengths, hasMedicineCue } from './extract';

const TODAY = { year: 2026, month: 12, day: 7 };
const read = (text: string) => analyzeLabel(text, { today: TODAY, allergies: ['peanut', 'milk', 'egg', 'gluten'] });
const field = (text: string, id: string) => read(text).fields.find((f) => f.id === id)?.value ?? null;

describe('English medicine labels', () => {
  it('recognises an English tablet box and reads strength and dose', () => {
    const text = 'Ibuprofen Tablets 200 mg\nTake 1 tablet every 6 hours\nEXP 2027.08.31';
    const result = read(text);
    expect(result.kind).toBe('medicine');
    expect(field(text, 'spec')).toBe('200 mg');
    expect(field(text, 'dose')).toMatch(/^Take 1 tablet every 6 hours/);
    expect(result.speechEn).toContain('Strength，200 mg');
    expect(result.speechZh).toContain('请遵医嘱');
  });

  it('reads mcg, µg, g, ml and IU strengths', () => {
    expect(extractStrengths('Levothyroxine 100 mcg')).toEqual(['100 mcg']);
    expect(extractStrengths('Misoprostol 200µg tablets')).toEqual(['200µg']);
    expect(extractStrengths('Amoxicillin 0.5g / 250 mg per 5 ml')).toEqual(['0.5g', '250 mg', '5 ml']);
    expect(extractStrengths('Vitamin D3 1000 IU')).toEqual(['1000 IU']);
    expect(extractStrengths('Epinephrin 300 Mikrogramm')).toEqual(['300 Mikrogramm']);
    expect(extractStrengths('size 12mgx')).toEqual([]);
  });

  it('treats German and French box words as medicine', () => {
    expect(read('Codein 50 mg\nTabletten').kind).toBe('medicine');
    expect(hasMedicineCue('Paracétamol 500 mg comprimés')).toBe(true);
  });

  it('does not call a food panel with milligrams a medicine', () => {
    const text = 'Ingredients: oats, sugar\nNutrition: Sodium 140mg';
    expect(hasMedicineCue(text)).toBe(false);
    expect(read(text).kind).not.toBe('medicine');
    expect(field(text, 'spec')).toBeNull();
  });

  it('does not call a supplement-facts panel with capsules a medicine', () => {
    const text = 'Supplement Facts\nServing Size 2 Capsules\nVitamin C 500 mg\nTake 2 capsules daily';
    expect(hasMedicineCue(text)).toBe(false);
    expect(read(text).kind).not.toBe('medicine');
  });

  it('does not call a drink with mg per 100 ml a medicine', () => {
    expect(read('维生素C饮料\n每100mL 含维生素C 21 mg\n配料：水，白砂糖').kind).not.toBe('medicine');
    expect(read('Vitamin C 21 mg/100 ml\nchew 1 gummy\nEnergy 40 kcal').kind).not.toBe('medicine');
  });

  it('needs a dosing word or pack wording next to a bare strength', () => {
    expect(hasMedicineCue('Batch 12 mg lot 7')).toBe(false);
    expect(hasMedicineCue('Codeine Phosphate 60 mg Tablets')).toBe(true);
    expect(hasMedicineCue('Flucloxacillin 500 mg\nCapsules BP')).toBe(true);
    expect(hasMedicineCue('Paracetamol 500 mg\nDosage: 1-2 every 4 hours')).toBe(true);
  });
});
