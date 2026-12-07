/**
 * Traditional -> simplified fold for the words the safety rules look for: allergens,
 * date labels, medicine words and pack wording (Taiwan, Hong Kong, Macau packs).
 * Only characters that never appear in simplified text are mapped, so simplified input is unchanged.
 */
const PAIRS =
  '麥麦雞鸡鷄鸡麩麸質质堅坚開开魚鱼類类鱈鳕鮭鲑鮪鲔蝦虾殼壳貝贝蟹蟹製制產产廠厂過过營营養养鹽盐藥药準准號号劑剂膠胶錠锭規规淨净價价單单項项檢检應应時时間间內内於于為为與与個个歲岁顆颗復复處处醫医師师請请閱阅讀读說说書书註注標标簽签種种這这黃黄醬酱葉叶鮮鲜層层濃浓餅饼麵面飯饭雜杂糧粮總总熱热鈉钠維维礦矿鐵铁鋅锌鈣钙凍冻儲储環环陽阳歡欢關关閉闭啟启換换購购買买賣卖費费證证認认識识條条碼码東东門门來来從从後后當当經经長长濕湿溫温乾干涼凉見见參参選选適适齡龄嬰婴兒儿婦妇損损傷伤腎肾臟脏壓压氣气壞坏變变異异鹼碱鋁铝裝装賞赏聯联絡络據据並并無无屬属導导險险腸肠癥症療疗愛爱寶宝貨货樂乐萬万億亿爾尔歐欧亞亚韓韩蘇苏紅红綠绿藍蓝雙双轉转鬆松'.split('');

const FOLD = new Map<string, string>();
for (let i = 0; i + 1 < PAIRS.length; i += 2) {
  if (PAIRS[i] !== PAIRS[i + 1]) FOLD.set(PAIRS[i], PAIRS[i + 1]);
}

export function foldTraditional(text: string): string {
  let out = '';
  for (const ch of text) out += FOLD.get(ch) ?? ch;
  return out;
}
