import { priceText } from './extract';
import type { ReadResult } from './analyze';
import { formatExpiryDate } from './dates';

export type Answer = { zh: string; en: string; confident: boolean };

const CN_INDEX: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

function paragraphIndex(question: string): number | null {
  const zh = /第([一二三四五六七八九十\d]+)段/.exec(question);
  if (zh) {
    const token = zh[1];
    if (/^\d+$/.test(token)) return Number(token);
    return CN_INDEX[token] ?? null;
  }
  if (/second paragraph/i.test(question)) return 2;
  if (/first paragraph/i.test(question)) return 1;
  if (/third paragraph/i.test(question)) return 3;
  return null;
}

function both(zh: string, en: string, confident = true): Answer {
  return { zh, en, confident };
}

export function answerQuestion(result: ReadResult, question: string): Answer {
  const q = question.trim();
  if (!q) {
    return both('请说出或输入问题。', 'Type or speak a question.', true);
  }
  if (result.couldNotRead) {
    return both(result.speechZh, result.speechEn, true);
  }

  if (/能吃吗|可以吃吗|能不能吃|safe to take|should i take/i.test(q)) {
    return both(
      '我不能判断能不能吃。我只会读包装上的字。请咨询药师或医生。' +
        (result.dosages.length ? `包装上的用法是：${result.dosages.join('，')}。` : ''),
      'I cannot say whether you should take it. I only read the package. Ask a pharmacist or doctor.' +
        (result.dosages.length ? ` The package says: ${result.dosages.join(', ')}.` : ''),
      true,
    );
  }

  if (/过期|到期|保质|有效期|expir|use by|best before/i.test(q)) {
    if (!result.expiry) {
      return both(
        '没有读到可靠的生产日期加保质期，也没有读到标明的到期日，所以我不能判断是否过期。',
        'I did not read a reliable expiry, or a production date plus shelf life, so I cannot say if it is expired.',
        true,
      );
    }
    const whenZh = formatExpiryDate(result.expiry.date, result.expiry.precision, 'zh');
    const whenEn = formatExpiryDate(result.expiry.date, result.expiry.precision, 'en');
    if (result.expiry.confidence === 'low') {
      return both(
        `日期不确定。读到的可能是${whenZh}，请找人确认。`,
        `The date is uncertain. It may say ${whenEn}. Please have someone check.`,
        true,
      );
    }
    if (result.expiry.status === 'expired') {
      return both(`已经过期。到期日是${whenZh}。`, `It is already expired. The expiry date is ${whenEn}.`, true);
    }
    if (result.expiry.status === 'soon' && result.expiry.precision === 'month') {
      return both(`本月到期，包装只印了月份：${whenZh}。`, `It expires this month; the pack prints only the month: ${whenEn}.`, true);
    }
    if (result.expiry.status === 'soon') {
      return both(
        `还没过期，但在7天内。到期日是${whenZh}，还有${result.expiry.days}天。`,
        `It is not expired yet, but it is within 7 days. Expiry is ${whenEn}, ${result.expiry.days} days from today.`,
        true,
      );
    }
    return both(
      `按今天的日期，还没过期。到期日是${whenZh}，还有${result.expiry.days}天。`,
      `As of today it is not expired. Expiry is ${whenEn}, ${result.expiry.days} days from today.`,
      true,
    );
  }

  if (/花生|牛奶|鸡蛋|麸质|过敏|大豆|坚果|芝麻|peanut|milk|egg|gluten|allergen|soy|nut|sesame/i.test(q)) {
    const asked = result.presentAllergens.filter((hit) => q.includes(hit.zh) || new RegExp(hit.en, 'i').test(q));
    if (/过敏|allergen/i.test(q) && asked.length === 0) {
      if (result.matchedAllergens.length === 0) {
        return both(
          result.presentAllergens.length
            ? `读到了${result.presentAllergens.map((hit) => hit.zh).join('、')}，但它们不在你的清单里。`
            : '没有读到清单上的过敏原词。我只匹配写出来的词，不会推断没写上的配料。',
          result.presentAllergens.length
            ? `I read ${result.presentAllergens.map((hit) => hit.en).join(', ')}, and none of those are on your list.`
            : 'I did not read an allergen from your list. I only match words that are written. I do not infer hidden ingredients.',
          true,
        );
      }
      return both(
        `和你的清单一致的有：${result.matchedAllergens.map((hit) => hit.zh).join('、')}。`,
        `On your list, I found: ${result.matchedAllergens.map((hit) => hit.en).join(', ')}.`,
        true,
      );
    }
    if (asked.length) {
      return both(`有。读到了${asked.map((hit) => `${hit.zh}（${hit.evidence}）`).join('、')}。`, `Yes. I read ${asked.map((hit) => hit.evidence).join(', ')}.`, true);
    }
    if (/花生|peanut/i.test(q)) return both('没有读到花生。', 'I did not read peanut.', true);
    if (/牛奶|milk/i.test(q)) {
      return both('没有读到牛奶、奶粉或乳清这些词。我不会把拿铁自动当成牛奶。', 'I did not read milk, milk powder, or whey. I do not assume a latte contains milk.', true);
    }
    if (/鸡蛋|egg/i.test(q)) return both('没有读到鸡蛋。', 'I did not read egg.', true);
    if (/麸质|gluten|小麦|wheat/i.test(q)) return both('没有读到麸质、小麦、大麦或黑麦。', 'I did not read gluten, wheat, barley, or rye.', true);
  }

  if (/怎么吃|用法|用量|dosage|how (?:do i|to) take|how many/i.test(q)) {
    if (result.dosages.length === 0) {
      return both('没有读到用法用量。', 'I did not read a dose.', true);
    }
    const prefix = result.kind === 'medicine' ? '这不是用药建议。包装上写的是：' : '包装上写的是：';
    const prefixEn = result.kind === 'medicine' ? 'This is not medical advice. The package says: ' : 'The package says: ';
    return both(`${prefix}${result.dosages.join('，')}。`, `${prefixEn}${result.dosages.join(', ')}.`, true);
  }

  if (/多少钱|价格|多钱|price|cost|how much/i.test(q)) {
    if (result.prices.length === 0) return both('没有读到价格。', 'I did not read any prices.', true);
    const zh = result.prices.map((price) => `${price.name}${priceText(price, 'zh')}`).join('，');
    const en = result.prices.map((price) => `${price.name} ${priceText(price, 'en')}`).join(', ');
    return both(`读到的价格是：${zh}。`, `Prices I read: ${en}.`, true);
  }

  const index = paragraphIndex(q);
  if (index !== null) {
    const paragraph = result.paragraphs[index - 1];
    if (!paragraph) {
      return both(`没有第${index}段。我只读到${result.paragraphs.length}段。`, `There is no paragraph ${index}. I only have ${result.paragraphs.length}.`, true);
    }
    return both(`第${index}段：${paragraph}`, `Paragraph ${index}: ${paragraph}`, true);
  }

  if (/台阶|地滑|危险|hazard|steps|wet floor/i.test(q)) {
    if (result.hazards.length === 0) return both('没有读到台阶、地滑或高压这类提醒。', 'I did not read a hazard such as steps, wet floor, or high voltage.', true);
    return both(
      `有。${result.hazards.map((hazard) => hazard.zh).join('、')}。`,
      `Yes. ${result.hazards.map((hazard) => hazard.en).join(', ')}.`,
      true,
    );
  }

  if (/再读|全文|read (?:it )?again|read all|repeat/i.test(q)) {
    return both(result.speechZh, result.speechEn, true);
  }

  if (/这是什么|what is this/i.test(q)) {
    return both(result.speechZh, result.speechEn, true);
  }

  const lines = result.normalizedText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && q.split(/\s+/).some((word) => word.length > 1 && line.includes(word)));
  if (lines.length) {
    return both(`相关的原文是：${lines.slice(0, 3).join(' ')}`, `The closest text is: ${lines.slice(0, 3).join(' ')}`, true);
  }

  return both(
    '我只能根据已经识别的文字回答，没有找到对应内容。可以问过期、过敏原、价格、用法，或第几段。',
    'I can only answer from the text I already read, and I did not find that. You can ask about expiry, allergens, prices, the dose, or a paragraph.',
    false,
  );
}
