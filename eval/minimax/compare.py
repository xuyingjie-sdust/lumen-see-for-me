#!/usr/bin/env python3
"""Three/four-way comparison: intended (prompt/drawn) labels vs MiniMax vision labels vs Lumen output vs our dataset labels.
Writes compare.json + prints a summary. Cohen's kappa on binary allergen flags (default-4) and on expiry status."""
import json, os, re, unicodedata, collections, math
HERE = os.path.dirname(os.path.abspath(__file__)); EVAL = os.path.dirname(HERE)
TODAY = (2026, 12, 7)
DEF4 = ['peanut', 'milk', 'egg', 'gluten']

def jl(p): return [json.loads(l) for l in open(p)] if os.path.exists(p) else []
def last_ok(p):
    d = {}
    for r in jl(p):
        if 'error' not in r: d[r['id']] = r
    return d

def kappa(pairs):
    """Cohen's kappa for a list of (a, b) categorical labels."""
    n = len(pairs)
    if not n: return None
    po = sum(a == b for a, b in pairs) / n
    ca, cb = collections.Counter(a for a, _ in pairs), collections.Counter(b for _, b in pairs)
    pe = sum(ca[k] * cb[k] for k in set(ca) | set(cb)) / n / n
    return None if pe == 1 else round((po - pe) / (1 - pe), 3)

def wilson(k, n, z=1.959964):
    if not n: return None
    p = k / n; d = 1 + z * z / n; c = (p + z * z / (2 * n)) / d; h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return {'k': k, 'n': n, 'p': round(p, 3), 'lo': round(max(0, c - h), 3), 'hi': round(min(1, c + h), 3)}

def nrm(s): return re.sub(r'[\s\W_]+', '', unicodedata.normalize('NFKC', s or '').lower())
def nums(s):
    s = unicodedata.normalize('NFKC', s or '').lower().replace(' ', '').replace('µg', 'mcg')
    return sorted(re.findall(r'\d+(?:\.\d+)?(?:mcg|mg|g|ml)', s))
def bare(s): return sorted(re.findall(r'\d+(?:\.\d+)?', unicodedata.normalize('NFKC', s or '').replace(',', '.')))
def status_of(iso):
    if not iso or not re.match(r'\d{4}-\d{2}-\d{2}$', iso): return 'none'
    import datetime
    try: d = (datetime.date.fromisoformat(iso) - datetime.date(*TODAY)).days
    except ValueError: return 'none'
    return 'expired' if d < 0 else 'soon' if d <= 7 else 'ok'
def mm_allergens(lab): return set(a for a in (lab or {}).get('allergens') or [] if isinstance(a, str))
def field_eq(name, a, b):
    if name == 'strength':
        # same numbers; a hand label without a unit ("500") matches "500 mg"
        na, nb = bare(a), bare(b)
        return bool(na) and na == nb
    if name == 'name': return bool(nrm(a)) and nrm(a) == nrm(b)
    return (a or None) == (b or None)

out = {}
# ---------------- synthetic composites (intended labels exact by construction) ----------------
specs = {r['id']: r for r in jl(os.path.join(HERE, 'synth2_specs.jsonl')) if r.get('usable')}
mm = last_ok(os.path.join(HERE, 'labels_synth2_MiniMax-M3.1-Flash.jsonl'))
lumen = {r['id']: r for r in jl(os.path.join(EVAL, 'out', 'mm-pipeline.jsonl')) if 'pred' in r}
ids = [i for i in specs if i in mm and i in lumen]
S = {'n_specs': len(specs), 'n_mm_labeled': len(mm), 'n_lumen': len(lumen), 'n_all3': len(ids)}
sources = {
    'intended': lambda i: {'name': specs[i]['name'], 'strength': specs[i]['strength'], 'expiry': specs[i]['expiry'], 'allergens': set(specs[i]['allergens'])},
    'minimax': lambda i: {'name': (mm[i]['label'] or {}).get('name'), 'strength': (mm[i]['label'] or {}).get('strength'),
                          'expiry': (mm[i]['label'] or {}).get('expiry'), 'allergens': mm_allergens(mm[i]['label'])},
    'lumen': lambda i: {'name': lumen[i]['pred'].get('title'), 'strength': lumen[i]['pred'].get('spec') or lumen[i]['pred'].get('dose'),
                        'expiry': lumen[i]['pred'].get('expiry'), 'allergens': set(lumen[i]['pred'].get('present') or [])},
}
for a, b in (('intended', 'minimax'), ('intended', 'lumen'), ('minimax', 'lumen')):
    res = {}
    for fld in ('name', 'expiry', 'strength'):
        sub = [i for i in ids if fld != 'strength' or specs[i]['category'] == 'medicine']
        res[f'{fld}_exact'] = wilson(sum(field_eq(fld, sources[a](i)[fld], sources[b](i)[fld]) for i in sub), len(sub))
    res['status_kappa'] = kappa([(status_of(sources[a](i)['expiry']), status_of(sources[b](i)['expiry'])) for i in ids])
    fo = [i for i in ids if specs[i]['category'] == 'food']
    res['allergen_kappa_def4'] = kappa([(al in sources[a](i)['allergens'], al in sources[b](i)['allergens']) for i in fo for al in DEF4])
    res['allergen_set_exact_def4'] = wilson(sum({x for x in sources[a](i)['allergens'] if x in DEF4} == {x for x in sources[b](i)['allergens'] if x in DEF4} for i in fo), len(fo))
    S[f'{a}_vs_{b}'] = res
# by script for intended vs each
for sc in ('zh', 'en'):
    sub = [i for i in ids if specs[i]['script'] == sc]
    S[f'expiry_exact_{sc}'] = {k: wilson(sum(field_eq('expiry', sources['intended'](i)['expiry'], sources[k](i)['expiry']) for i in sub), len(sub)) for k in ('minimax', 'lumen')}
dis = []
for i in ids:
    m, l, t = sources['minimax'](i), sources['lumen'](i), sources['intended'](i)
    if m['expiry'] != l['expiry']:
        dis.append({'id': i, 'field': 'expiry', 'intended': t['expiry'], 'minimax': m['expiry'], 'lumen': l['expiry'], 'stamp': specs[i]['stamp_lines'][-1]})
S['minimax_lumen_expiry_disagreements'] = len(dis); S['disagreement_examples'] = dis[:15]
out['synth2'] = S

# ---------------- real OFF ingredient panels: second annotator for label noise ----------------
man = {r['id']: r for r in jl(os.path.join(EVAL, 'manifest.jsonl'))}
mmo = last_ok(os.path.join(HERE, 'labels_off_MiniMax-M3.1-Flash.jsonl'))
lum = {r['id']: r for r in jl(os.path.join(EVAL, 'out', 'main-pipeline.jsonl')) if 'pred' in r}
oid = [i for i in mmo if mmo[i].get('label') and i in man]
O = {'n_labeled': len(mmo), 'n_parsed': len(oid), 'n_unparsed': len(mmo) - len(oid)}
O['minimax_unreadable'] = sum(1 for i in oid if not mmo[i]['label'].get('readable'))
rd = [i for i in oid if mmo[i]['label'].get('readable')]
pairs = {'off_vs_minimax': [], 'off_vs_lumen': [], 'minimax_vs_lumen': []}
per = {al: [] for al in DEF4}
noise = collections.Counter(); ex = []
for i in rd:
    tr = man[i]['truth']; traces = set(tr.get('traces') or [])
    off = set(tr.get('allergens') or []); mma = mm_allergens(mmo[i]['label']); lu = set(lum[i]['pred'].get('present') or []) if i in lum else None
    for al in DEF4:
        if al in traces: continue
        pairs['off_vs_minimax'].append((al in off, al in mma)); per[al].append((al in off, al in mma))
        if lu is not None:
            pairs['off_vs_lumen'].append((al in off, al in lu)); pairs['minimax_vs_lumen'].append((al in mma, al in lu))
        if (al in off) != (al in mma):
            noise['off_only' if al in off else 'minimax_only'] += 1
            if len(ex) < 25: ex.append({'id': i, 'allergen': al, 'off_tag': al in off, 'minimax': al in mma, 'lumen': (al in lu) if lu is not None else None})
for k, v in pairs.items():
    O[k] = {'kappa': kappa(v), 'agree': wilson(sum(a == b for a, b in v), len(v)), 'n_pairs': len(v)}
O['per_allergen_kappa_off_vs_minimax'] = {al: kappa(v) for al, v in per.items()}
O['disagreements'] = dict(noise)
img_dis = sum(1 for i in rd if ({a for a in man[i]['truth'].get('allergens') or [] if a in DEF4} - set(man[i]['truth'].get('traces') or []))
              != ({a for a in mm_allergens(mmo[i]['label']) if a in DEF4} - set(man[i]['truth'].get('traces') or [])))
O['images_with_any_def4_disagreement'] = wilson(img_dis, len(rd))
O['examples'] = ex
for sc in ('zh', 'en'):
    sub = [(al in set(man[i]['truth'].get('allergens') or []), al in mm_allergens(mmo[i]['label'])) for i in rd if man[i]['script'] == sc for al in DEF4 if al not in set(man[i]['truth'].get('traces') or [])]
    O[f'kappa_off_vs_minimax_{sc}'] = {'kappa': kappa(sub), 'n_pairs': len(sub)}
# overlap with the hand-verified noise sample
hv = json.load(open(os.path.join(EVAL, 'label_noise.json'))) if os.path.exists(os.path.join(EVAL, 'label_noise.json')) else {}
O['hand_verified_overlap'] = len([i for i in rd if i in json.dumps(hv)])
out['off'] = O

# ---------------- real medicine boxes / menus (hand labels) ----------------
mmm = last_ok(os.path.join(HERE, 'labels_med_MiniMax-M3.1-Flash.jsonl'))
mid = [i for i in mmm if mmm[i].get('label') and man.get(i, {}).get('category') == 'medicine' and man[i]['truth'].get('strength')]
M = {'n': len(mid)}
if mid:
    M['strength_exact_ours_vs_minimax'] = wilson(sum(field_eq('strength', man[i]['truth']['strength'], mmm[i]['label'].get('strength')) for i in mid), len(mid))
    M['strength_exact_ours_vs_lumen'] = wilson(sum(field_eq('strength', man[i]['truth']['strength'], (lum.get(i) or {}).get('pred', {}).get('spec') or (lum.get(i) or {}).get('pred', {}).get('dose')) for i in mid), len(mid))
    M['name_match_ours_vs_minimax'] = wilson(sum(nrm(man[i]['truth']['name']) in nrm(mmm[i]['label'].get('name')) or (nrm(mmm[i]['label'].get('name')) and nrm(mmm[i]['label'].get('name')) in nrm(man[i]['truth']['name'])) for i in mid), len(mid))
    M['category_medicine_minimax'] = wilson(sum(mmm[i]['label'].get('category') == 'medicine' for i in mid), len(mid))
    M['category_medicine_lumen'] = wilson(sum((lum.get(i) or {}).get('pred', {}).get('kind') == 'medicine' for i in mid), len(mid))
    M['strength_disagreements'] = [{'id': i, 'ours': man[i]['truth']['strength'], 'minimax': mmm[i]['label'].get('strength')} for i in mid
                                   if not field_eq('strength', man[i]['truth']['strength'], mmm[i]['label'].get('strength'))][:20]
out['medicine'] = M

# ---------------- pure text-to-image attempt (v1) ----------------
v1 = jl(os.path.join(HERE, 'synth_specs.jsonl')); mv1 = last_ok(os.path.join(HERE, 'labels_synth1_MiniMax-M3.1-Flash.jsonl'))
out['synth1_text_to_image'] = {'n': len(v1), 'text_rendered_correctly': sum(1 for r in v1 if r.get('text_rendered_correctly')),
    'minimax_reads_intended_expiry': sum(1 for r in v1 if (mv1.get(r['id'], {}).get('label') or {}).get('expiry') == r['expiry']),
    'minimax_reads_intended_name': sum(1 for r in v1 if nrm((mv1.get(r['id'], {}).get('label') or {}).get('name')) == nrm(r['name']))}

# ---------------- API usage ----------------
calls = jl(os.path.join(HERE, 'calls.jsonl')); cc = collections.Counter(); tok = collections.Counter()
for c in calls:
    ok = (c.get('base_resp') or {}).get('status_code', 0) == 0 and c['status'] == 200
    cc[(c['path'], c['model'], 'ok' if ok else f"fail:{c['status']}/{(c.get('base_resp') or {}).get('status_code')}")] += 1
    u = c.get('usage') or {}
    tok[(c['model'], 'in')] += u.get('prompt_tokens', 0); tok[(c['model'], 'out')] += u.get('completion_tokens', 0)
out['api_calls'] = {' '.join(k): v for k, v in sorted(cc.items())}
out['tokens'] = {' '.join(k): v for k, v in sorted(tok.items())}
PRICE = {'MiniMax-M4': (5, 20), 'MiniMax-M3.1-Flash': (1, 4)}  # 元 / M tokens, pay-as-you-go list price (platform.minimaxi.com)
img_ok = sum(v for k, v in cc.items() if k[0] == '/v1/image_generation' and k[2] == 'ok')
eq = img_ok * 0.025 + sum(tok[(m, 'in')] / 1e6 * p[0] + tok[(m, 'out')] / 1e6 * p[1] for m, p in PRICE.items())
out['payg_equivalent_cny'] = round(eq, 2)
out['quota_snapshots'] = jl(os.path.join(HERE, 'quota.jsonl'))
json.dump(out, open(os.path.join(HERE, 'compare.json'), 'w'), ensure_ascii=False, indent=1, default=list)
print(json.dumps({k: v for k, v in out.items() if k != 'quota_snapshots'}, ensure_ascii=False, indent=1, default=list)[:6000])
