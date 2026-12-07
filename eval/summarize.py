#!/usr/bin/env python3
"""Print compact tables from eval/out/metrics.json (used to write RESULTS.md)."""
import json, sys
m = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'eval/out/metrics.json'))['variants']
def f(x, pct=True):
    if not x or x.get('p', x.get('value')) is None: return '—'
    if 'p' in x: return f"{100*x['p']:.1f}% [{100*x['lo']:.1f}–{100*x['hi']:.1f}] ({x['k']}/{x['n']})"
    v = x['value']; return f"{v:.3f} [{x['lo']:.3f}–{x['hi']:.3f}] n={x['n']}" if v < 5 else f"{v:.0f} [{x['lo']:.0f}–{x['hi']:.0f}] n={x['n']}"
KEYS = ['n', 'dangerRecall', 'imageAlertRecall', 'falseAlertRate', 'falseAlertRateTextCleaned', 'cerMedian', 'nameFound', 'isMed', 'strengthInText', 'strengthExact', 'doseExact',
        'isMenu', 'priceFound', 'expiryExact', 'wrongDate', 'expiryAlert', 'falseExpiryAlert', 'yolo', 'ttfaMedian', 'ttfaP90', 'totalMedian']
for vk, groups in m.items():
    for gk, a in groups.items():
        if len(sys.argv) > 2 and not any(s in f'{vk} {gk}' for s in sys.argv[2:]): continue
        print(f'## {vk} :: {gk}')
        for k in KEYS:
            if k in a: print(f'  {k}: {a[k] if k == "n" else f(a[k])}')
