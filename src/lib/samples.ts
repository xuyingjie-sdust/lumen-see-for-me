export type Sample = {
  id: string;
  file: string;
  titleZh: string;
  titleEn: string;
  hintZh: string;
  hintEn: string;
};

export const SAMPLES: Sample[] = [
  {
    id: 'medicine-soon',
    file: 'medicine-soon.png',
    titleZh: '药盒，7天内到期',
    titleEn: 'Medicine box, within 7 days',
    hintZh: '安稳片，有效期至 2026年12月10日',
    hintEn: 'Anwen tablets, expiry 10 December 2026',
  },
  {
    id: 'snack-expired',
    file: 'snack-expired.png',
    titleZh: '食品，已过期，含花生和牛奶',
    titleEn: 'Snack, expired, peanut and milk',
    hintZh: '生产日期加保质期 12 个月',
    hintEn: 'Production date plus 12 months',
  },
  {
    id: 'cafe-menu',
    file: 'cafe-menu.png',
    titleZh: '咖啡菜单和价格',
    titleEn: 'Cafe menu and prices',
    hintZh: '花生摩卡、鸡蛋三明治、热牛奶',
    hintEn: 'Peanut mocha, egg sandwich, hot milk',
  },
  {
    id: 'biscuit-label',
    file: 'biscuit-label.png',
    titleZh: '饼干配料表',
    titleEn: 'Biscuit ingredients',
    hintZh: '麸质、花生、牛奶、鸡蛋，尚未过期',
    hintEn: 'Gluten, peanut, milk, egg, not expired',
  },
  {
    id: 'bus-sign',
    file: 'bus-sign.png',
    titleZh: '公交站牌，有台阶',
    titleEn: 'Bus stop sign, steps',
    hintZh: '只有文字，没有地图',
    hintEn: 'Text only, no map',
  },
  {
    id: 'letter',
    file: 'letter.png',
    titleZh: '一封通知，两段',
    titleEn: 'A notice, two paragraphs',
    hintZh: '里面的日期不是保质期',
    hintEn: 'The date is not a shelf life',
  },
  {
    id: 'shampoo',
    file: 'shampoo.png',
    titleZh: '洗发水，保质期还长',
    titleEn: 'Shampoo, long shelf life',
    hintZh: '没有安全提醒',
    hintEn: 'No safety alert',
  },
  {
    id: 'blurry-label',
    file: 'blurry-label.png',
    titleZh: '故意模糊的标签',
    titleEn: 'Deliberately blurry label',
    hintZh: '读不清时不会猜日期',
    hintEn: 'If it cannot read, it will not guess a date',
  },
];

export function sampleUrl(file: string): string {
  const base = import.meta.env.BASE_URL;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}samples/${file}`;
}
