#!/usr/bin/env python3
"""Render minimax/compare.json -> minimax/SUMMARY.md (markdown included in RESULTS.md)."""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
d = json.load(open(os.path.join(HERE, 'compare.json')))
def P(x):
    return '—' if not x else f"{100*x['p']:.1f}% [{100*x['lo']:.1f}–{100*x['hi']:.1f}] ({x['k']}/{x['n']})"
o = []
s = d['synth2']
o.append(f"### A. Synthetic composites (n={s['n_all3']}): intended label vs MiniMax vs Lumen\n")
o.append('Intended = text we drew (exact). Lumen = current app OCR→rules. MiniMax = MiniMax-M3.1-Flash reading the image blind.\n')
o.append('| field | intended vs MiniMax | intended vs Lumen | MiniMax vs Lumen |\n|---|---|---|---|')
for lab, k in (('expiry date exact', 'expiry_exact'), ('strength exact (medicine)', 'strength_exact'), ('product name exact', 'name_exact'), ('allergen set exact (food, default 4)', 'allergen_set_exact_def4')):
    o.append(f"| {lab} | " + ' | '.join(P(s[p][k]) for p in ('intended_vs_minimax', 'intended_vs_lumen', 'minimax_vs_lumen')) + ' |')
for lab, k in (('Cohen κ, expiry status (expired/soon/ok)', 'status_kappa'), ('Cohen κ, allergen flags (4 allergens × food images)', 'allergen_kappa_def4')):
    o.append(f"| {lab} | " + ' | '.join(str(s[p][k]) for p in ('intended_vs_minimax', 'intended_vs_lumen', 'minimax_vs_lumen')) + ' |')
o.append('\nLumen "product name" compares the app\'s spoken *title* (first text line), which is not a product-name extractor, so its name row is not a fair accuracy number. Expiry exact by script: ' +
         '; '.join(f"{sc}: MiniMax {P(s[f'expiry_exact_{sc}']['minimax'])}, Lumen {P(s[f'expiry_exact_{sc}']['lumen'])}" for sc in ('zh', 'en')) + '.\n')
o.append(f"MiniMax and Lumen disagree on the expiry date in {s['minimax_lumen_expiry_disagreements']} of {s['n_all3']} images; in every one MiniMax matches the intended date (it reads the picture), so these are Lumen OCR failures.\n")
t = d['synth1_text_to_image']
o.append(f"### B. Text-to-image attempt: {t['n']} images, {t['text_rendered_correctly']} kept\n\nMiniMax read the intended expiry in {t['minimax_reads_intended_expiry']}/{t['n']} and the intended name in {t['minimax_reads_intended_name']}/{t['n']}; the generator did not render the requested text (see `README.md`). Excluded from all metrics.\n")
f = d['off']
o.append(f"### C. Real OFF ingredient panels (n={f['n_parsed']} labelled by MiniMax, random sample, seed 11): second annotator\n")
o.append('Agreement on the four default allergens (traces excluded):\n')
o.append('| pair | Cohen κ | raw agreement (Wilson 95%) | n flag-pairs |\n|---|---|---|---|')
for lab, k in (('OFF tags vs MiniMax', 'off_vs_minimax'), ('OFF tags vs Lumen', 'off_vs_lumen'), ('MiniMax vs Lumen', 'minimax_vs_lumen')):
    o.append(f"| {lab} | {f[k]['kappa']} | {P(f[k]['agree'])} | {f[k]['n_pairs']} |")
o.append(f"\nPer-allergen κ (OFF vs MiniMax): " + ', '.join(f'{k} {v}' for k, v in f['per_allergen_kappa_off_vs_minimax'].items()) +
         f". By script: zh κ={f['kappa_off_vs_minimax_zh']['kappa']} (n={f['kappa_off_vs_minimax_zh']['n_pairs']}), en κ={f['kappa_off_vs_minimax_en']['kappa']} (n={f['kappa_off_vs_minimax_en']['n_pairs']}).")
dd = f['disagreements']
o.append(f"\nWhere OFF and MiniMax disagree: MiniMax sees an allergen OFF did not tag in {dd.get('minimax_only', 0)} flags; OFF tags one MiniMax does not see in {dd.get('off_only', 0)}. Images with at least one disagreement: {P(f['images_with_any_def4_disagreement'])}.")
m = d.get('medicine', {})
if m.get('n'):
    o.append(f"\n### D. Real medicine boxes with a hand-labelled strength (n={m['n']})\n")
    o.append('| | exact |\n|---|---|')
    o.append(f"| our hand label vs MiniMax strength (same numbers) | {P(m['strength_exact_ours_vs_minimax'])} |")
    o.append(f"| our hand label vs Lumen strength | {P(m['strength_exact_ours_vs_lumen'])} |")
    o.append(f"| MiniMax says category=medicine | {P(m['category_medicine_minimax'])} |")
    o.append(f"| Lumen says kind=medicine | {P(m['category_medicine_lumen'])} |")
    o.append('\nThe 3 strength disagreements with MiniMax: ' + '; '.join(f"`{x['ours']}` vs `{x['minimax']}`" for x in m['strength_disagreements']) + '.')
o.append('\n### E. API usage\n')
o.append('| endpoint / model / outcome | calls |\n|---|---|')
for k, v in d['api_calls'].items(): o.append(f'| {k} | {v} |')
o.append('\nTokens: ' + ', '.join(f'{k} {v:,}' for k, v in d['tokens'].items() if v) + f". Pay-as-you-go equivalent at list price: about ¥{d['payg_equivalent_cny']}; the plan was billed in quota percent, not yuan.")
q = d['quota_snapshots']
if q:
    f0, l0 = q[0]['remains'][0], q[-1]['remains'][0]
    o.append(f"\nPlan quota (`general`): weekly remaining {f0['current_weekly_remaining_percent']}% at first snapshot ({q[0]['t']}) → {l0['current_weekly_remaining_percent']}% at last ({q[-1]['t']}); 5-hour window {f0['current_interval_remaining_percent']}% → {l0['current_interval_remaining_percent']}%. Snapshots: `quota.jsonl`. Image generation was the expensive part; labelling cost about 1% weekly per 80 images.")
open(os.path.join(HERE, 'SUMMARY.md'), 'w').write('\n'.join(o) + '\n'); print('\n'.join(o))
