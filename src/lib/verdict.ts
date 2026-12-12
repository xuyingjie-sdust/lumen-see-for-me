import type { DocKind, ReadResult } from './analyze';

export type VerdictLevel = 'stop' | 'care' | 'ok' | 'info' | 'unread';

export type Verdict = {
  level: VerdictLevel;
  wordZh: string;
  wordEn: string;
  /** What the big text says after the word: "已过期，含花生". */
  reasonsZh: string;
  reasonsEn: string;
  /** The one sentence that is spoken and shown first. */
  lineZh: string;
  lineEn: string;
};

const PACKAGED = new Set<DocKind>(['medicine', 'nutrition', 'product']);

const STOP_WORD: Partial<Record<DocKind, { zh: string; en: string }>> = {
  nutrition: { zh: '别吃', en: "Don't eat" },
  medicine: { zh: '先别用', en: 'Hold off' },
  product: { zh: '别用', en: "Don't use" },
};

const KIND_INFO: Record<DocKind, { zh: string; en: string }> = {
  medicine: { zh: '药盒', en: 'medicine box' },
  nutrition: { zh: '配料表', en: 'ingredient list' },
  menu: { zh: '菜单', en: 'menu' },
  sign: { zh: '告示', en: 'sign' },
  letter: { zh: '信件', en: 'letter' },
  product: { zh: '商品', en: 'product' },
  unknown: { zh: '文字', en: 'text' },
};

type Reason = { zh: string; en: string };

function joinZh(items: Reason[]): string {
  return items.map((item) => item.zh).join('，');
}
function joinEn(items: Reason[]): string {
  return items.map((item) => item.en).join(', ');
}

/**
 * One short verdict for simple mode. It reports what the label shows. It is never a
 * statement that something is safe, and for medicine it points to a pharmacist or doctor.
 */
export function verdictOf(result: ReadResult): Verdict {
  if (result.couldNotRead) {
    return build('unread', { zh: '没读清', en: 'Not clear' }, [{ zh: '不猜日期，请重拍', en: 'no date guessed, retake the photo' }], result.kind);
  }

  const packaged = PACKAGED.has(result.kind);
  const stop: Reason[] = [];
  const care: Reason[] = [];
  const expiry = result.expiry;

  if (expiry && expiry.confidence === 'high') {
    if (expiry.days < 0) stop.push({ zh: '已过期', en: 'expired' });
    else if (expiry.precision === 'month' && expiry.status === 'soon') care.push({ zh: '本月到期', en: 'expires this month' });
    else if (expiry.days === 0) care.push({ zh: '今天到期', en: 'expires today' });
    else if (expiry.days === 1) care.push({ zh: '明天到期', en: 'expires tomorrow' });
    else if (expiry.status === 'soon') care.push({ zh: `${expiry.days}天后到期`, en: `expires in ${expiry.days} days` });
  }

  if (result.matchedAllergens.length > 0) {
    const zh = result.matchedAllergens.map((hit) => hit.zh).join('、');
    const en = result.matchedAllergens.map((hit) => hit.en).join(', ');
    if (packaged) stop.push({ zh: `含${zh}`, en: `contains ${en}` });
    else care.push({ zh: `有${zh}`, en: `has ${en}` });
  }

  for (const alert of result.alerts) {
    if (alert.id === 'taking') care.push({ zh: '是你在用的药', en: 'a medicine you take' });
    else if (alert.id === 'same-ingredient') care.push({ zh: '成分和你的药相同', en: 'same ingredient as your medicine' });
    else if (alert.id === 'date-uncertain') care.push({ zh: '日期不确定', en: 'date uncertain' });
    else if (alert.id === 'date-unconfirmed') care.push({ zh: '日期读不全', en: 'date cut off' });
    else if (alert.id.startsWith('hazard-')) care.push({ zh: `有${alert.titleZh}`, en: `watch for ${alert.titleEn}` });
  }

  if (stop.length > 0) {
    const word = STOP_WORD[result.kind] ?? { zh: '有问题', en: 'Problem' };
    return build('stop', word, [...stop, ...care], result.kind);
  }
  if (care.length > 0) return build('care', { zh: '留意', en: 'Check' }, care, result.kind);

  if (packaged) {
    if (expiry && expiry.confidence === 'high' && expiry.status === 'ok') {
      const none = result.kind === 'medicine' ? [{ zh: '没过期', en: 'not expired' }] : [{ zh: '没过期，没有你的过敏原', en: 'not expired, none of your allergens' }];
      return build('ok', { zh: '没发现问题', en: 'Nothing found' }, none, result.kind);
    }
    return build('care', { zh: '留意', en: 'Check' }, [{ zh: '没读到到期日，请看包装', en: 'no expiry date read, check the pack' }], result.kind);
  }

  const info = KIND_INFO[result.kind];
  return build('info', { zh: '已读', en: 'Read' }, [{ zh: info.zh, en: info.en }], result.kind);
}

function build(level: VerdictLevel, word: { zh: string; en: string }, reasons: Reason[], kind: DocKind): Verdict {
  const reasonsZh = joinZh(reasons);
  const reasonsEn = joinEn(reasons);
  const refer = kind === 'medicine' && level === 'stop';
  const lineZh = `${word.zh}：${reasonsZh}。${refer ? '请问药师或医生。' : ''}`;
  const lineEn = `${word.en}: ${reasonsEn}.${refer ? ' Ask a pharmacist or doctor.' : ''}`;
  return { level, wordZh: word.zh, wordEn: word.en, reasonsZh, reasonsEn, lineZh, lineEn };
}

/** What simple mode speaks: the verdict only. Medicine always adds the short non-advice line. */
export function verdictSpeech(result: ReadResult, verdict: Verdict, lang: 'zh' | 'en'): string {
  const line = lang === 'zh' ? verdict.lineZh : verdict.lineEn;
  if (result.kind !== 'medicine' || result.couldNotRead) return line;
  return lang === 'zh' ? `${line}这不是用药建议。` : `${line} This is not medical advice.`;
}
