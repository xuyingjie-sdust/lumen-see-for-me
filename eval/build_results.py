#!/usr/bin/env python3
"""RESULTS.template.md + generated tables -> RESULTS.md. Run after score.mjs, report.py, minimax/compare.py, minimax/summary.py."""
import os, re, json
H = os.path.dirname(os.path.abspath(__file__))
t = open(os.path.join(H, 'RESULTS.template.md')).read()
tables = open(os.path.join(H, 'out', 'tables.md')).read()
tables_main_part, _, ba = tables.partition('<!-- BEFORE_AFTER -->')
blocks = re.split(r'\n(?=\*\*)', tables_main_part)
def pick(pred): return '\n'.join(b for b in blocks if pred(b))
main = pick(lambda b: any(k in b[:80] for k in ('Real photos', 'Food ingredient', 'Food front', 'Medicine boxes', 'Menus')))
hard = pick(lambda b: any(k in b[:80] for k in ('Synthetic degradations', 'Stamp style', 'by degradation')))
mm = pick(lambda b: 'MiniMax-scene' in b[:80])
t = t.replace('<!--BEFORE_AFTER-->', ba.strip()).replace('<!--TABLES_MAIN-->', main).replace('<!--TABLES_HARD-->', hard).replace('<!--TABLES_MM-->', mm)
t = t.replace('<!--MINIMAX_SUMMARY-->', open(os.path.join(H, 'minimax', 'SUMMARY.md')).read().replace('\n### ', '\n#### ').replace('### A.', '#### A.'))
c = json.load(open(os.path.join(H, 'minimax', 'compare.json')))['off']
noise = (f"- **Second annotator** (`minimax/`): MiniMax-M3.1-Flash labelled a random sample of **{c['n_parsed']}** OFF ingredient panels. Allergen-flag agreement OFF vs MiniMax: κ = {c['off_vs_minimax']['kappa']} "
         f"(raw {100*c['off_vs_minimax']['agree']['p']:.1f}%); {c['images_with_any_def4_disagreement']['k']}/{c['images_with_any_def4_disagreement']['n']} images ({100*c['images_with_any_def4_disagreement']['p']:.0f}%) have at least one disagreement, "
         f"and {c['disagreements'].get('minimax_only', 0)} of {c['disagreements'].get('minimax_only', 0) + c['disagreements'].get('off_only', 0)} disagreeing flags are allergens MiniMax sees and OFF did not tag, matching the direction of our hand check.")
t = t.replace('<!--MINIMAX_NOISE-->', noise)
open(os.path.join(H, 'RESULTS.md'), 'w').write(t); print('wrote RESULTS.md', len(t))
