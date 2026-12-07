#!/usr/bin/env python3
"""Generate synthetic package photos with MiniMax image-01. The prompt fixes the on-pack text; that text is the
intended label (truth). Seeded. Usage: python3 make_synth.py --start 0 --count 10
Writes images/<id>.jpg and appends specs to synth_specs.jsonl (one per image, includes prompt)."""
import argparse, base64, json, os, random, datetime
import mm

HERE = os.path.dirname(os.path.abspath(__file__))
TODAY = datetime.date(2026, 12, 7)
MED_ZH = [('布洛芬缓释胶囊', '0.3g', '一次1粒，一日2次'), ('对乙酰氨基酚片', '0.5g', '一次1片，一日3次'), ('阿莫西林胶囊', '0.25g', '一次2粒，一日3次'),
          ('氯雷他定片', '10mg', '一次1片，一日1次'), ('盐酸二甲双胍片', '0.5g', '一次1片，一日2次'), ('复方甘草片', '0.3g', '一次3片，一日3次'),
          ('奥美拉唑肠溶胶囊', '20mg', '一次1粒，一日1次'), ('维生素C片', '0.1g', '一次2片，一日3次'), ('头孢克肟分散片', '0.1g', '一次1片，一日2次'),
          ('蒙脱石散', '3g', '一次1袋，一日3次')]
MED_EN = [('Ibuprofen Tablets', '200 mg', 'Take 1 tablet every 6 hours'), ('Paracetamol Tablets', '500 mg', 'Take 2 tablets up to 4 times a day'),
          ('Loratadine Tablets', '10 mg', 'Take 1 tablet once a day'), ('Cetirizine Tablets', '10 mg', 'Take 1 tablet once a day'),
          ('Omeprazole Capsules', '20 mg', 'Take 1 capsule daily'), ('Aspirin Tablets', '75 mg', 'Take 1 tablet daily'),
          ('Amoxicillin Capsules', '500 mg', 'Take 1 capsule 3 times a day'), ('Naproxen Tablets', '250 mg', 'Take 1 tablet twice a day')]
FOOD_ZH = [('原味苏打饼干', ['小麦粉', '植物油', '白砂糖', '食用盐'], ['gluten']), ('花生牛轧糖', ['白砂糖', '花生', '奶粉', '蛋清'], ['peanut', 'milk', 'egg']),
           ('牛奶蛋卷', ['小麦粉', '鸡蛋', '牛奶', '白砂糖'], ['gluten', 'egg', 'milk']), ('海苔米饼', ['大米', '海苔', '植物油', '食用盐'], []),
           ('芝麻花生酥', ['花生', '芝麻', '白砂糖', '麦芽糖'], ['peanut']), ('奶油面包', ['小麦粉', '奶油', '鸡蛋', '白砂糖'], ['gluten', 'egg']),
           ('绿豆糕', ['绿豆', '白砂糖', '植物油'], []), ('黄油曲奇', ['小麦粉', '黄油', '鸡蛋', '牛奶'], ['gluten', 'egg', 'milk'])]
FOOD_EN = [('Peanut Butter Cookies', ['wheat flour', 'peanuts', 'sugar', 'butter (milk)'], ['gluten', 'peanut', 'milk']),
           ('Plain Rice Crackers', ['rice', 'sunflower oil', 'salt'], []), ('Egg Noodles', ['wheat flour', 'egg', 'salt'], ['gluten', 'egg']),
           ('Milk Chocolate Bar', ['sugar', 'cocoa butter', 'whole milk powder', 'soy lecithin'], ['milk']),
           ('Oat Granola', ['oats', 'honey', 'almonds', 'sunflower oil'], []), ('Cheese Crackers', ['wheat flour', 'cheese (milk)', 'salt'], ['gluten', 'milk'])]
SCENES = ['on a kitchen table', 'held in one hand', 'on a bathroom shelf', 'on a desk next to a phone', 'on a bed sheet', 'on a pharmacy counter']

def pick_expiry(rng):
    bucket = rng.choice(['expired', 'soon', 'ok'])
    days = {'expired': -rng.randint(1, 700), 'soon': rng.randint(0, 7), 'ok': rng.randint(40, 900)}[bucket]
    return TODAY + datetime.timedelta(days=days), bucket

def spec(i, rng):
    kind = 'medicine' if i % 2 == 0 else 'food'
    script = 'zh' if rng.random() < 0.6 else 'en'
    exp, bucket = pick_expiry(rng)
    s = {'id': f'mm-synth-{i:03d}', 'category': kind, 'script': script, 'scene': rng.choice(SCENES), 'status': bucket,
         'expiry': exp.isoformat(), 'days_from_today': (exp - TODAY).days}
    if kind == 'medicine':
        name, strength, dose = rng.choice(MED_ZH if script == 'zh' else MED_EN)
        s.update(name=name, strength=strength, dose=dose, allergens=[])
        if script == 'zh':
            lines = [name, f'规格：{strength}', f'用法用量：{dose}', f'有效期至：{exp:%Y.%m.%d}']
        else:
            lines = [name, strength, dose, f'EXP {exp:%Y/%m/%d}']
        obj = 'a small white cardboard medicine box'
    else:
        name, ings, al = rng.choice(FOOD_ZH if script == 'zh' else FOOD_EN)
        s.update(name=name, strength=None, dose=None, allergens=al)
        if script == 'zh':
            lines = [name, '配料：' + '、'.join(ings), f'保质期至：{exp:%Y.%m.%d}']
        else:
            lines = [name, 'Ingredients: ' + ', '.join(ings), f'Best before {exp:%Y-%m-%d}']
        obj = 'a snack package'
    s['stamp_lines'] = lines
    text = ' / '.join(f'"{l}"' for l in lines)
    s['prompt'] = (f'Casual smartphone photo of {obj} {s["scene"]}, handheld snapshot, slightly tilted, ordinary indoor light, '
                   f'no color grading, not cinematic, realistic. The package front is printed in plain black sans-serif text, '
                   f'large and legible, exactly these lines and nothing else: {text}.')
    return s

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--start', type=int, default=0); ap.add_argument('--count', type=int, default=10)
    ap.add_argument('--seed', type=int, default=20261208); a = ap.parse_args()
    os.makedirs(os.path.join(HERE, 'images'), exist_ok=True)
    done = set()
    specp = os.path.join(HERE, 'synth_specs.jsonl')
    if os.path.exists(specp):
        done = {json.loads(l)['id'] for l in open(specp)}
    for i in range(a.start, a.start + a.count):
        s = spec(i, random.Random(a.seed * 1000 + i))
        if s['id'] in done:
            continue
        r = mm.image(s['prompt'], aspect_ratio='3:4', response_format='base64', seed=a.seed + i, n=1)
        imgs = (r.get('data') or {}).get('image_base64') or []
        if not imgs:
            print(s['id'], 'FAILED', json.dumps(r)[:300]); continue
        open(os.path.join(HERE, 'images', s['id'] + '.jpg'), 'wb').write(base64.b64decode(imgs[0]))
        with open(specp, 'a') as f:
            f.write(json.dumps(s, ensure_ascii=False) + '\n')
        print(s['id'], 'ok', s['script'], s['category'])

if __name__ == '__main__':
    main()
