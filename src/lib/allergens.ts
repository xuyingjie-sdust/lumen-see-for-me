export type Allergen = {
  id: string;
  zh: string;
  en: string;
  patterns: RegExp[];
};

/**
 * Patterns are written to avoid a known false alarm: bare 乳 matches 乳酸菌,
 * which is not a milk ingredient. 拿铁 is also not inferred as milk.
 */
export const ALLERGENS: Allergen[] = [
  { id: 'peanut', zh: '花生', en: 'peanut', patterns: [/花生/, /peanuts?/i] },
  {
    id: 'milk',
    zh: '牛奶',
    en: 'milk',
    patterns: [/牛奶/, /牛乳/, /奶粉/, /乳清/, /酪蛋白/, /乳糖/, /\bmilk\b/i, /\bwhey\b/i, /\bcasein\b/i],
  },
  { id: 'egg', zh: '鸡蛋', en: 'egg', patterns: [/鸡蛋/, /蛋清/, /蛋黄/, /\beggs?\b/i] },
  {
    id: 'gluten',
    zh: '麸质',
    en: 'gluten',
    patterns: [/麸质/, /小麦粉/, /小麦/, /大麦/, /黑麦/, /\bgluten\b/i, /\bwheat\b/i, /\bbarley\b/i, /\brye\b/i],
  },
  { id: 'soy', zh: '大豆', en: 'soy', patterns: [/大豆/, /\bsoy\b/i] },
  {
    id: 'nuts',
    zh: '坚果',
    en: 'tree nuts',
    patterns: [/坚果/, /杏仁/, /腰果/, /榛子/, /核桃/, /开心果/, /\balmonds?\b/i, /\bcashews?\b/i],
  },
  { id: 'sesame', zh: '芝麻', en: 'sesame', patterns: [/芝麻/, /\bsesame\b/i] },
  { id: 'fish', zh: '鱼类', en: 'fish', patterns: [/鱼类/, /鱼肉/, /三文鱼/, /金枪鱼/, /鳕鱼/, /\bfish\b/i] },
  { id: 'shellfish', zh: '甲壳类', en: 'shellfish', patterns: [/甲壳/, /虾/, /蟹/, /\bshrimp\b/i, /\bcrab\b/i] },
];

export const DEFAULT_ALLERGIES = ['peanut', 'milk', 'egg', 'gluten'];

export type AllergenHit = { id: string; zh: string; en: string; evidence: string };

export function findAllergens(text: string): AllergenHit[] {
  const hits: AllergenHit[] = [];
  for (const item of ALLERGENS) {
    for (const pattern of item.patterns) {
      const match = pattern.exec(text);
      if (match) {
        hits.push({ id: item.id, zh: item.zh, en: item.en, evidence: match[0] });
        break;
      }
    }
  }
  return hits;
}
