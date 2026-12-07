#!/usr/bin/env python3
"""eval/results.png from eval/out/metrics.json: baseline (raw OCR + naive rules) vs Lumen pipeline (low-memory mode:
YOLO framing + OCR + rules; full mode adds a VLM caption that cannot change alerts) with Wilson 95% CIs."""
import json, os
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
plt.rcParams['font.family'] = ['DejaVu Sans']
HERE = os.path.dirname(os.path.abspath(__file__))
M = json.load(open(os.path.join(HERE, 'out', 'metrics.json')))['variants']
COL = {'baseline': '#9aa0a6', 'pipeline': '#1a73e8', 'v2': '#34a853', 'tessppv5': '#f29900'}
NAME = {'baseline': 'Baseline: raw OCR + naive keywords', 'pipeline': 'Before: Lumen 48b8095', 'v2': 'Rules fixes (Tesseract only, low-memory mode)', 'tessppv5': 'Rules fixes + PP-OCR second read (current main)'}

def get(v, g, k):
    x = M.get(v, {}).get(g, {}).get(k)
    return None if not x or x.get('p') is None else x

def panel(ax, title, rows, variants, set_):
    width = 0.8 / len(variants)
    for j, var in enumerate(variants):
        xs, ys, lo, hi = [], [], [], []
        for i, (lab, g, k) in enumerate(rows):
            x = get(f'{set_}-{var}', g, k)
            if not x: continue
            xs.append(i + (j - (len(variants) - 1) / 2) * width); ys.append(100 * x['p'])
            lo.append(100 * (x['p'] - x['lo'])); hi.append(100 * (x['hi'] - x['p']))
        ax.bar(xs, ys, width, yerr=[lo, hi], capsize=3, color=COL[var], label=NAME[var])
        for x_, y_ in zip(xs, ys): ax.text(x_, y_ + 2, f'{y_:.0f}', ha='center', va='bottom', fontsize=7)
    ax.set_xticks(range(len(rows))); ax.set_xticklabels([r[0] for r in rows], fontsize=8)
    ax.set_ylim(0, 110); ax.set_ylabel('%'); ax.set_title(title, fontsize=10); ax.grid(axis='y', alpha=.3)

def n(set_, g='all'): return M.get(f'{set_}-pipeline', {}).get(g, {}).get('n', 0)

fig, axes = plt.subplots(1, 3, figsize=(17, 5.2), gridspec_kw={'width_ratios': [1.35, 1, 1]})
panel(axes[0], f'Real photos (Open Food Facts + Wikimedia Commons, n={n("main")})', [
    ('Allergen\nrecall', 'all', 'dangerRecall'),
    ('False alert ↓\n(text-cleaned)', 'all', 'falseAlertRateTextCleaned'),
    ('Medicine box\nrecognised', 'cat:medicine', 'isMed'),
    ('Strength\nexact', 'cat:medicine', 'strengthExact'),
    ('Menu\nrecognised', 'cat:menu', 'isMenu'),
], [v for v in ('baseline', 'pipeline', 'v2', 'tessppv5') if f'main-{v}' in M], 'main')
panel(axes[1], f'Synthetic degradations + rendered stamps (n={n("hard")})', [
    ('Allergen\nrecall', 'all', 'dangerRecall'),
    ('Expiry date\nexact', 'kind:stamp', 'expiryExact'),
    ('Expired/soon\nalert', 'kind:stamp', 'expiryAlert'),
    ('Wrong date\nspoken ↓', 'kind:stamp', 'wrongDate'),
], [v for v in ('baseline', 'pipeline', 'v2', 'tessppv5') if f'hard-{v}' in M], 'hard')
panel(axes[2], f'MiniMax image-01 scenes + drawn labels (synthetic, n={n("mm")})', [
    ('Allergen\nrecall', 'all', 'dangerRecall'),
    ('Expiry date\nexact', 'all', 'expiryExact'),
    ('Expired/soon\nalert', 'all', 'expiryAlert'),
    ('Strength\nexact', 'cat:medicine', 'strengthExact'),
    ('Wrong date\nspoken ↓', 'all', 'wrongDate'),
], [v for v in ('baseline', 'pipeline', 'v2', 'tessppv5') if f'mm-{v}' in M], 'mm')
h, l = axes[1].get_legend_handles_labels()
fig.legend(h, l, loc='lower center', ncol=4, fontsize=9, frameon=False)
fig.suptitle('Lumen evaluation. Error bars: Wilson 95% CI. Left: real photos. Middle and right: synthetic degradations / drawn labels, not real photos. ↓ = lower is better.', fontsize=11)
fig.tight_layout(rect=(0, 0.07, 1, 0.95))
fig.savefig(os.path.join(HERE, 'results.png'), dpi=130)
print('wrote eval/results.png')
