import { describe, expect, it } from 'vitest';
import { analyzeLabel } from './analyze';
import { verdictOf, verdictSpeech } from './verdict';

const TODAY = { year: 2026, month: 12, day: 12 };
const ALLERGIES = ['peanut', 'milk', 'egg', 'gluten'];
const run = (text: string, medicines: string[] = []) => analyzeLabel(text, { today: TODAY, allergies: ALLERGIES, medicines });

const EXPIRED_SNACK = '演示食品\n品名：花生牛奶燕麦棒\n配料：燕麦、花生、全脂牛奶粉、白砂糖\n生产日期：2024年01月15日\n保质期：12个月';
const FINE_SNACK = '演示食品\n品名：燕麦棒\n配料：燕麦、白砂糖\n生产日期：2026年11月01日\n保质期：12个月';
const MEDICINE_SOON = '演示药盒\n品名：安稳片\n规格：0.25克 x 24片\n用法用量：一次2片，一日3次\n有效期至：2026年12月15日';
const MEDICINE_FINE = '演示药盒\n品名：安稳片\n规格：0.25克 x 24片\n用法用量：一次2片，一日3次\n有效期至：2027年12月15日';
const MEDICINE_EXPIRED = '演示药盒\n品名：安稳片\n规格：0.25克 x 24片\n用法用量：一次2片，一日3次\n有效期至：2026年12月10日';

describe('verdictOf', () => {
  it('expired snack with listed allergens: stop, reasons in order', () => {
    const verdict = verdictOf(run(EXPIRED_SNACK));
    expect(verdict.level).toBe('stop');
    expect(verdict.wordZh).toBe('别吃');
    expect(verdict.lineZh).toBe('别吃：已过期，含花生、牛奶。');
    expect(verdict.lineEn).toBe("Don't eat: expired, contains peanut, milk.");
  });

  it('allergen alone on a packaged food is stop', () => {
    const verdict = verdictOf(run('演示食品\n品名：花生酱\n配料：花生、白砂糖\n生产日期：2026年11月01日\n保质期：12个月'));
    expect(verdict.level).toBe('stop');
    expect(verdict.reasonsZh).toBe('含花生');
  });

  it('no expiry problem and no allergen is ok, and never says "safe"', () => {
    const verdict = verdictOf(run(FINE_SNACK));
    expect(verdict.level).toBe('ok');
    expect(verdict.wordZh).toBe('没发现问题');
    expect(verdict.lineZh).not.toMatch(/安全|可以吃/);
  });

  it('an allergen the user turned off does not make a verdict', () => {
    const result = analyzeLabel(EXPIRED_SNACK, { today: TODAY, allergies: [] });
    expect(verdictOf(result).reasonsZh).toBe('已过期');
  });

  it('expiring within 7 days is care, with the day count', () => {
    const verdict = verdictOf(run(MEDICINE_SOON));
    expect(verdict.level).toBe('care');
    expect(verdict.reasonsZh).toBe('3天后到期');
  });

  it('medicine: expired says hold off and points to a pharmacist or doctor, never dosing advice', () => {
    const verdict = verdictOf(run(MEDICINE_EXPIRED));
    expect(verdict.level).toBe('stop');
    expect(verdict.wordZh).toBe('先别用');
    expect(verdict.lineZh).toContain('请问药师或医生');
    expect(verdict.lineZh).not.toMatch(/一次|每日|服用|吃/);
  });

  it('medicine that is fine: ok, spoken line adds the non-advice sentence', () => {
    const result = run(MEDICINE_FINE);
    const verdict = verdictOf(result);
    expect(verdict.level).toBe('ok');
    expect(verdictSpeech(result, verdict, 'zh')).toBe('没发现问题：没过期。这不是用药建议。');
    expect(verdictSpeech(result, verdict, 'en')).toContain('This is not medical advice.');
  });

  it('a medicine on the user list is care', () => {
    const verdict = verdictOf(run(MEDICINE_FINE, ['安稳片']));
    expect(verdict.level).toBe('care');
    expect(verdict.reasonsZh).toContain('是你在用的药');
  });

  it('a printed pack with no readable expiry is care, not ok', () => {
    const verdict = verdictOf(run('演示药盒\n品名：安稳片\n用法用量：一次2片，一日3次'));
    expect(verdict.level).toBe('care');
    expect(verdict.reasonsZh).toContain('没读到到期日');
  });

  it('a cut-off date is care and says so', () => {
    const verdict = verdictOf(run('演示药盒\n品名：安稳片\n用法用量：一次2片，一日3次\n有效期至：2026年12月1'));
    expect(verdict.level).toBe('care');
    expect(verdict.reasonsZh).toContain('日期读不全');
  });

  it('an unreadable photo is unread and says it will not guess a date', () => {
    const verdict = verdictOf(run('x'));
    expect(verdict.level).toBe('unread');
    expect(verdict.lineZh).toContain('不猜日期');
  });

  it('a menu with a listed allergen is care, not stop', () => {
    const verdict = verdictOf(run('街角咖啡菜单\n美式咖啡 18元\n花生摩卡 peanut 26元\n热牛奶 16元'));
    expect(verdict.level).toBe('care');
    expect(verdict.reasonsZh).toBe('有花生、牛奶');
  });

  it('a sign with steps is care', () => {
    const verdict = verdictOf(run('示范路公交站\n请留意脚下台阶\n开往城东 首班 6:00 末班 22:00'));
    expect(verdict.level).toBe('care');
    expect(verdict.reasonsZh).toBe('有台阶');
  });

  it('a letter is just read', () => {
    const verdict = verdictOf(run('学生事务处\n尊敬的家长：\n第一段 作业截止日期是2026年12月20日。\n第二段 请按时提交。\n此致'));
    expect(verdict.level).toBe('info');
    expect(verdict.wordZh).toBe('已读');
  });

  it('the verdict never contains more than one sentence before the medicine referral', () => {
    const verdict = verdictOf(run(EXPIRED_SNACK));
    expect(verdict.lineZh.split('。').filter(Boolean)).toHaveLength(1);
  });
});
