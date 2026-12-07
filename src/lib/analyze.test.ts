import { describe, expect, it } from 'vitest';
import { findAllergens } from './allergens';
import { analyzeLabel } from './analyze';
import { answerQuestion } from './qa';

const TODAY = { year: 2026, month: 12, day: 7 };
const ALLERGIES = ['peanut', 'milk', 'egg', 'gluten'];

function read(text: string, allergies = ALLERGIES) {
  return analyzeLabel(text, { today: TODAY, allergies });
}

describe('safety alerts come first', () => {
  it('flags a printed expiry inside 7 days and speaks the medicine disclaimer after it', () => {
    const result = read(`演示药盒
品名：安稳片
规格：0.25克 x 24片
用法用量：一次2片，一日3次
有效期至：2026年12月10日
演示专用不是真实药品`);
    expect(result.kind).toBe('medicine');
    expect(result.expiry).toMatchObject({
      status: 'soon',
      days: 3,
      source: 'explicit',
      date: { year: 2026, month: 12, day: 10 },
    });
    expect(result.alerts.map((alert) => alert.id)).toEqual(['soon']);
    expect(result.disclaimerZh).toContain('不是用药建议');
    const speech = result.speechZh;
    expect(speech.startsWith('安全提醒')).toBe(true);
    expect(speech.indexOf('7天内')).toBeLessThan(speech.indexOf('安稳片'));
    expect(speech.indexOf('安稳片')).toBeLessThan(speech.indexOf('一次2片'));
    expect(speech.indexOf('一次2片')).toBeLessThan(speech.indexOf('到期日，'));
    expect(speech.indexOf('到期日，')).toBeLessThan(speech.indexOf('请遵医嘱'));
    expect(speech).not.toContain('不是用药建议');
    expect(result.speechFullZh.indexOf('请遵医嘱')).toBe(-1);
    expect(result.speechFullZh.indexOf('一次2片')).toBeLessThan(result.speechFullZh.indexOf('不是用药建议'));
    expect(result.dosages).toEqual(expect.arrayContaining(['一次2片,一日3次']));
  });

  it('computes expiry from 生产日期 plus 保质期 and speaks it before allergens', () => {
    const result = read(`演示食品
品名：花生牛奶燕麦棒
配料：燕麦、花生、全脂牛奶粉、白砂糖
生产日期：2024年01月15日
保质期：12个月`);
    expect(result.kind).toBe('nutrition');
    expect(result.expiry).toMatchObject({
      status: 'expired',
      source: 'computed',
      date: { year: 2025, month: 1, day: 15 },
    });
    expect(result.alerts.map((alert) => alert.id)).toEqual(['expired', 'allergen']);
    const speech = result.speechZh;
    expect(speech.indexOf('已经过期')).toBeGreaterThanOrEqual(0);
    expect(speech.indexOf('已经过期')).toBeLessThan(speech.indexOf('过敏原'));
    expect(speech.indexOf('过敏原')).toBeLessThan(speech.indexOf('花生牛奶燕麦棒'));
    expect(speech).not.toContain('不是用药建议');
  });

  it('announces allergens on a menu before the prices', () => {
    const result = read(`街角咖啡菜单
美式咖啡 18元
拿铁 22元
花生摩卡 26元
鸡蛋三明治 28元
热牛奶 16元`);
    expect(result.kind).toBe('menu');
    expect(result.expiry).toBeNull();
    expect(result.prices.map((price) => price.amount)).toEqual([18, 22, 26, 28, 16]);
    expect(result.matchedAllergens.map((hit) => hit.id)).toEqual(['peanut', 'milk', 'egg']);
    expect(result.speechZh.startsWith('安全提醒')).toBe(true);
    expect(result.speechZh.indexOf('过敏原')).toBeLessThan(result.speechZh.indexOf('街角咖啡'));
    expect(result.speechZh.indexOf('街角咖啡')).toBeLessThan(result.speechZh.indexOf('18元'));
  });

  it('does not alert when the computed expiry is still far away, but still names allergens', () => {
    const result = read(`燕麦饼干配料表
品名：燕麦夹心饼干
配料：小麦粉、花生酱、全脂牛奶粉、白砂糖、鸡蛋、食用盐
生产日期：2026年11月01日
保质期：12个月`);
    expect(result.expiry?.status).toBe('ok');
    expect(result.expiry?.date).toEqual({ year: 2027, month: 11, day: 1 });
    expect(result.alerts.map((alert) => alert.id)).toEqual(['allergen']);
    expect(result.matchedAllergens.map((hit) => hit.id)).toEqual(['peanut', 'milk', 'egg', 'gluten']);
  });

  it('puts a step hazard ahead of the rest of a bus sign', () => {
    const result = read(`示范路公交站
12路 开往图书馆
请留意脚下台阶`);
    expect(result.kind).toBe('sign');
    expect(result.alerts[0]?.id).toBe('hazard-台阶');
    expect(result.speechZh.startsWith('安全提醒')).toBe(true);
    expect(result.expiry).toBeNull();
  });

  it('does not treat a date in a letter as a product expiry', () => {
    const result = read(`尊敬的林同学
第一段
图书馆周六延长开放到晚上八点，请带学生证。
第二段
请于2026年12月20日前提交读书笔记。
此致`);
    expect(result.kind).toBe('letter');
    expect(result.expiry).toBeNull();
    expect(result.alerts).toEqual([]);
    expect(result.speechZh).not.toContain('安全提醒');
    expect(result.speechZh).not.toContain('已经过期');
    expect(result.speechZh).toContain('不是商品保质期');
    expect(result.paragraphs).toHaveLength(2);
  });

  it('leaves a long shelf life quiet', () => {
    const result = read(`清风洗发水
品牌：清风
品名：清爽去屑洗发水
净含量：500毫升
生产日期：2026年12月01日
保质期：36个月`);
    expect(result.kind).toBe('product');
    expect(result.expiry?.status).toBe('ok');
    expect(result.alerts).toEqual([]);
    expect(result.speechZh.startsWith('安全提醒')).toBe(false);
  });

  it('warns when another brand shares an ingredient with a saved medicine', () => {
    const result = analyzeLabel('品名：芬必得\n用法用量：一次1粒', {
      today: TODAY,
      allergies: [],
      medicines: ['布洛芬'],
    });
    expect(result.alerts.map((alert) => alert.id)).toEqual(['same-ingredient']);
    const speech = result.speechZh;
    expect(speech.indexOf('有效成分相同')).toBeLessThan(speech.indexOf('芬必得'));
    expect(speech.indexOf('芬必得')).toBeLessThan(speech.indexOf('请遵医嘱'));
    expect(speech).not.toContain('不是用药建议');
    expect(result.speechFullZh).toContain('不是用药建议');
  });

  it('matches a fish-oil ingredient against a fish allergy', () => {
    const result = analyzeLabel('品名：鱼油', { today: TODAY, allergies: ['fish'], medicines: [] });
    expect(result.matchedAllergens.map((hit) => hit.id)).toContain('fish');
    expect(result.speechZh.indexOf('过敏原')).toBeLessThan(result.speechZh.indexOf('鱼油'));
  });
});

describe('follow-up answers stay inside the extracted text', () => {
  const medicine = read(`演示药盒
品名：安稳片
用法用量：一次2片，一日3次
有效期至：2026年12月10日`);
  const letter = read(`尊敬的林同学
第一段
图书馆周六延长开放到晚上八点。
第二段
请于2026年12月20日前提交读书笔记。
此致`);

  it('answers expiry, dose, and price from the same text', () => {
    expect(answerQuestion(medicine, '什么时候过期').zh).toContain('7天内');
    expect(answerQuestion(medicine, '怎么吃').zh).toContain('一次2片,一日3次');
    expect(answerQuestion(medicine, '这个药能吃吗').zh).toContain('不能判断');
    const menu = read('街角咖啡菜单\n美式咖啡 18元\n拿铁 22元');
    expect(answerQuestion(menu, '多少钱').zh).toContain('18元');
  });

  it('reads the second paragraph and menu prices', () => {
    expect(answerQuestion(letter, '读第二段').zh).toContain('读书笔记');
    expect(answerQuestion(letter, 'Read the second paragraph').en).toContain('读书笔记');
    const menu = read('街角咖啡菜单\n美式咖啡 18元\n拿铁 22元');
    expect(answerQuestion(menu, '多少钱？').zh).toContain('18元');
  });
});

describe('allergen list', () => {
  it('matches written allergens and ignores 乳酸菌', () => {
    const hits = findAllergens('配料：小麦粉、花生酱、全脂牛奶粉、鸡蛋、乳酸菌');
    expect(hits.map((hit) => hit.id)).toEqual(['peanut', 'milk', 'egg', 'gluten']);
    expect(findAllergens('乳酸菌饮品，配料：水、白砂糖、乳酸菌')).toEqual([]);
    expect(findAllergens('拿铁 22元').map((hit) => hit.id)).not.toContain('milk');
    expect(findAllergens('热牛奶 16元').map((hit) => hit.id)).toContain('milk');
  });

  it('drops an allergen alert when the user turns that item off', () => {
    const text = '配料：花生、白砂糖';
    expect(read(text).alerts.some((alert) => alert.id === 'allergen')).toBe(true);
    expect(read(text, ['milk']).alerts.some((alert) => alert.id === 'allergen')).toBe(false);
  });

  it('warns when the label matches a saved medicine, before the name', () => {
    const result = analyzeLabel('品名：安稳片\n用法用量：一次1片，一日1次', {
      today: TODAY,
      allergies: [],
      medicines: ['安稳片'],
    });
    expect(result.alerts.some((alert) => alert.id === 'taking')).toBe(true);
    expect(result.speechZh.indexOf('在用药')).toBeLessThan(result.speechZh.indexOf('一次1片'));
    expect(result.speechZh.indexOf('安稳片')).toBeLessThan(result.speechZh.indexOf('一次1片'));
  });
});
