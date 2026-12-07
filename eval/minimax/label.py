#!/usr/bin/env python3
"""MiniMax vision labeling, same JSON schema for synthetic + real images. Resumable.
Usage: python3 label.py --set synth2|off --model MiniMax-M4 --threads 6 [--limit N]
Writes labels_<set>_<model>.jsonl"""
import argparse, base64, io, json, os, re, random, concurrent.futures as cf
from PIL import Image
import mm

HERE = os.path.dirname(os.path.abspath(__file__)); EVAL = os.path.dirname(HERE)
TAGS = ['peanut', 'milk', 'egg', 'gluten', 'soy', 'nuts', 'sesame', 'fish', 'shellfish']
PROMPT = f"""You are annotating a photo of a product package for an accessibility dataset. Read ONLY what is printed and legible in the photo; never guess.
Return one JSON object, no prose, with keys:
"readable": true if any product text is legible else false,
"category": "medicine" | "food" | "menu" | "other",
"name": product name exactly as printed (original language/script), or null,
"strength": per-unit drug strength exactly as printed (e.g. "0.5g", "200 mg"), or null,
"expiry": expiry / best-before / use-by date as YYYY-MM-DD if printed, else null (do not compute from production date),
"allergens": list of allergen groups that are explicitly present in printed ingredients or allergen statements, chosen from {TAGS} (gluten = wheat/barley/rye/spelt; nuts = tree nuts; milk includes butter/cheese/whey/casein/lactose; egg includes egg white/yolk),
"ingredients_text": the ingredients list as printed, or null."""

def b64(path, maxside=1280):
    im = Image.open(path).convert('RGB'); im.thumbnail((maxside, maxside))
    buf = io.BytesIO(); im.save(buf, 'JPEG', quality=88); return base64.b64encode(buf.getvalue()).decode()

def parse(txt):
    txt = re.sub(r'<think>.*?</think>', '', txt or '', flags=re.S)
    m = re.search(r'\{.*\}', txt, re.S)
    if not m: return None
    try: return json.loads(m.group(0))
    except Exception: return None

def label(model, iid, path):
    import time
    for attempt in range(4):  # Token Plan per-minute rate limit (429): back off, never parallelise around it
        r = _label_call(model, path)
        if r.get('http_error') != 429: break
        time.sleep(60 * (attempt + 1))
    if 'http_error' in r or not r.get('choices'):
        return {'id': iid, 'error': json.dumps(r)[:400]}
    msg = r['choices'][0]['message']
    return {'id': iid, 'effort': 'low', 'label': parse(msg.get('content')), 'raw': (msg.get('content') or '')[:3000], 'usage': r.get('usage')}

def _label_call(model, path):
    return mm.chat(model, [{'role': 'user', 'content': [{'type': 'text', 'text': PROMPT},
                {'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + b64(path)}}]}], max_completion_tokens=6000, temperature=0.01, reasoning_effort='low')

def items(which):
    if which == 'synth2':
        for l in open(os.path.join(HERE, 'synth2_specs.jsonl')):
            s = json.loads(l)
            if s.get('usable'): yield s['id'], os.path.join(HERE, 'images2', s['id'] + '.jpg')
    elif which == 'synth1':
        for l in open(os.path.join(HERE, 'synth_specs.jsonl')):
            s = json.loads(l); yield s['id'], os.path.join(HERE, 'images', s['id'] + '.jpg')
    elif which == 'off':
        recs = [json.loads(l) for l in open(os.path.join(EVAL, 'manifest.jsonl'))]
        recs = [r for r in recs if r['source'] == 'Open Food Facts' and r['panel'] == 'ingredients'
                and os.path.exists(os.path.join(EVAL, 'images', r['id'] + '.jpg'))]
        random.Random(11).shuffle(recs)
        for r in recs: yield r['id'], os.path.join(EVAL, 'images', r['id'] + '.jpg')
    elif which == 'med':
        for l in open(os.path.join(EVAL, 'manifest.jsonl')):
            r = json.loads(l)
            if r['category'] in ('medicine', 'menu') and os.path.exists(os.path.join(EVAL, 'images', r['id'] + '.jpg')):
                yield r['id'], os.path.join(EVAL, 'images', r['id'] + '.jpg')

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--set', required=True); ap.add_argument('--model', default='MiniMax-M4')
    ap.add_argument('--threads', type=int, default=6); ap.add_argument('--limit', type=int, default=0); a = ap.parse_args()
    outp = os.path.join(HERE, f'labels_{a.set}_{a.model}.jsonl')
    done = set()
    if os.path.exists(outp):
        done = {json.loads(l)['id'] for l in open(outp) if json.loads(l).get('label')}  # retry errors + unparsed
    todo = [(i, p) for i, p in items(a.set) if i not in done]
    if a.limit: todo = todo[:max(0, a.limit - len(done))]
    errs = 0
    import subprocess
    def weekly():
        out = subprocess.run(['python3', os.path.join(HERE, 'quota.py')], capture_output=True, text=True,
                             env={**os.environ, 'QNOTE': f'label {a.set} {a.model}'}).stdout
        try: return min(m['current_weekly_remaining_percent'] for m in json.loads(out)['remains'])
        except Exception: return 100
    FLOOR = int(os.environ.get('WEEKLY_FLOOR', '10'))
    with cf.ThreadPoolExecutor(a.threads) as ex, open(outp, 'a') as fo:
        for n, rec in enumerate(ex.map(lambda t: label(a.model, *t), todo)):
            if n % 60 == 59 and weekly() < FLOOR:
                print(f'STOP: weekly plan quota below {FLOOR}% floor', flush=True); os._exit(3)
            fo.write(json.dumps(rec, ensure_ascii=False) + '\n'); fo.flush()
            if 'error' in rec:
                errs += 1; print('ERR', rec['error'][:200], flush=True)
                if any(k in rec['error'] for k in ('1002', '1008', '2056', 'rate', 'quota', 'insufficient')) and errs > 5:
                    print('STOP: quota/rate errors'); os._exit(2)
    print('done', len(todo), 'errors', errs)

if __name__ == '__main__':
    main()
