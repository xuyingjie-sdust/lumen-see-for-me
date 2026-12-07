import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createWorker, PSM, type Worker } from 'tesseract.js';
import { analyzeLabel } from './analyze';

const TODAY = { year: 2026, month: 12, day: 7 };
const ALLERGIES = ['peanut', 'milk', 'egg', 'gluten'];

let worker: Worker;

beforeAll(async () => {
  worker = await createWorker('chi_sim+eng', 1, {
    langPath: resolve('public/tessdata'),
    gzip: true,
  });
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    preserve_interword_spaces: '1',
    user_defined_dpi: '300',
  });
});

afterAll(async () => {
  await worker.terminate();
});

async function readSample(name: string) {
  const image = readFileSync(resolve('public/samples', name));
  const { data } = await worker.recognize(image);
  return analyzeLabel(data.text, { today: TODAY, allergies: ALLERGIES });
}

describe('sample images through OCR', () => {
  it('reads the medicine box as expiring within 7 days and speaks the disclaimer after the alert', async () => {
    const result = await readSample('medicine-soon.png');
    expect(result.couldNotRead).toBe(false);
    expect(result.kind).toBe('medicine');
    expect(result.expiry).toMatchObject({ status: 'soon', days: 3, source: 'explicit' });
    expect(result.speechZh.startsWith('安全提醒')).toBe(true);
    expect(result.speechZh.indexOf('7天内')).toBeLessThan(result.speechZh.indexOf('不是用药建议'));
    expect(result.speechZh).toContain('安稳片');
  });

  it('computes an expired snack and matches peanut plus milk', async () => {
    const result = await readSample('snack-expired.png');
    expect(result.expiry).toMatchObject({ status: 'expired', source: 'computed' });
    expect(result.alerts.map((alert) => alert.id)).toEqual(['expired', 'allergen']);
    expect(result.matchedAllergens.map((hit) => hit.id)).toEqual(expect.arrayContaining(['peanut', 'milk']));
    expect(result.speechZh.indexOf('已经过期')).toBeLessThan(result.speechZh.indexOf('过敏原'));
  });

  it('reads menu prices and the peanut line', async () => {
    const result = await readSample('cafe-menu.png');
    expect(result.kind).toBe('menu');
    expect(result.prices.map((price) => price.amount)).toEqual(expect.arrayContaining([18, 22, 26, 28, 16]));
    expect(result.matchedAllergens.map((hit) => hit.id)).toEqual(expect.arrayContaining(['peanut', 'milk', 'egg']));
  });

  it('announces steps on the bus sign and does not invent an expiry', async () => {
    const result = await readSample('bus-sign.png');
    expect(result.kind).toBe('sign');
    expect(result.expiry).toBeNull();
    expect(result.alerts.some((alert) => alert.id === 'hazard-台阶')).toBe(true);
  });

  it('refuses to guess a date on the blurry label', async () => {
    const result = await readSample('blurry-label.png');
    expect(result.couldNotRead).toBe(true);
    expect(result.expiry).toBeNull();
    expect(result.alerts).toEqual([]);
  });
});
