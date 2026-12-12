import { addDays, formatDate, type CivilDate } from './dates';

/** The demo medicine box always expires this many days after the device date, so the demo never goes stale. */
export const MEDICINE_DEMO_DAYS = 3;

export function medicineDemoExpiry(today: CivilDate): CivilDate {
  return addDays(today, MEDICINE_DEMO_DAYS);
}

export type DemoCopy = { titleZh: string; titleEn: string; hintZh: string; hintEn: string };

export function medicineDemoCopy(today: CivilDate): DemoCopy {
  const expiry = medicineDemoExpiry(today);
  return {
    titleZh: `药盒，${MEDICINE_DEMO_DAYS}天后到期`,
    titleEn: `Medicine box, expires in ${MEDICINE_DEMO_DAYS} days`,
    hintZh: `安稳片，有效期至 ${formatDate(expiry, 'zh')}`,
    hintEn: `Anwen tablets, expiry ${formatDate(expiry, 'en')}`,
  };
}

/** The printed lines of the demo medicine box, in order. Pure, so a test can check them. */
export function medicineDemoLines(today: CivilDate): string[] {
  const expiry = medicineDemoExpiry(today);
  return [
    '演示药盒',
    '品名：安稳片',
    '规格：0.25克 x 24片',
    '用法用量：一次2片，一日3次',
    `有效期至：${expiry.year}年${expiry.month}月${expiry.day}日`,
    '演示专用不是真实药品',
  ];
}
