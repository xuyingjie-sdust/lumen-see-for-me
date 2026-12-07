#!/usr/bin/env python3
"""MiniMax-synth v2 (composite). image-01 cannot render exact Chinese/small text (see v1 in synth_specs.jsonl), so:
  1) image-01 generates a casual phone photo of a BLANK package (no text) -> bg/<id>.jpg
  2) we detect the blank front face (largest bright quadrilateral) and perspective-warp the exact label text onto it,
     multiply-blended so the photo's lighting/shading stays.  Label truth = the text we drew (exact by construction).
Usage: python3 make_synth2.py gen --start 0 --count 10 --threads 4 ; python3 make_synth2.py compose
"""
import argparse, base64, json, os, random, sys, concurrent.futures as cf
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import mm
from make_synth import spec

HERE = os.path.dirname(os.path.abspath(__file__))
BG, OUT = os.path.join(HERE, 'bg'), os.path.join(HERE, 'images2')
SPECS = os.path.join(HERE, 'synth2_specs.jsonl')
SEED = 20261209
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
FONTB = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
LIGHT = ['dim evening lamp light', 'ordinary indoor ceiling light', 'window daylight', 'warm kitchen light', 'harsh overhead light']
BOX = ['plain unbranded white cardboard box', 'plain unbranded cream-colored cardboard carton', 'plain unbranded white paper box']

def sid(i): return f'mm2-{i:03d}'

def full_spec(i):
    rng = random.Random(SEED * 1000 + i)
    s = spec(i, rng); s['id'] = sid(i)
    s['scene'] = s['scene'].replace('on a desk next to a phone', 'on a wooden desk')
    s['light'] = rng.choice(LIGHT); s['box'] = rng.choice(BOX)
    s['bg_prompt'] = (f'Casual smartphone photo of a {s["box"]} {s["scene"]}, {s["light"]}. The large front face of the box faces the camera '
                      f'almost straight on, filling about a third of the frame, and is completely blank and matte with no text, no logo, no print, no label. Handheld snapshot, '
                      f'slightly tilted, realistic, not cinematic, no color grading.')
    s.pop('prompt', None)
    return s

def gen_one(i):
    s = full_spec(i); p = os.path.join(BG, s['id'] + '.jpg')
    if os.path.exists(p): return s['id'], 'exists'
    import time
    for attempt in range(6):
        r = mm.image(s['bg_prompt'], aspect_ratio='3:4', response_format='base64', seed=SEED + i, n=1)
        if (r.get('base_resp') or {}).get('status_code') != 1002: break
        time.sleep(20 * (attempt + 1))
    imgs = (r.get('data') or {}).get('image_base64') or []
    if not imgs: return s['id'], 'FAILED ' + json.dumps(r)[:300]
    open(p, 'wb').write(base64.b64decode(imgs[0])); return s['id'], 'ok'

def find_face(img):
    """Largest bright convex quad (box front face) -> 4 points ordered tl,tr,br,bl, or None. Tries several edge thresholds."""
    h, w = img.shape[:2]
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB); L = lab[:, :, 0]
    best = None
    for blur in (3, 5, 9):
        Lb = cv2.GaussianBlur(L, (blur, blur), 0)
        for lo, hi in ((8, 24), (15, 45), (30, 90)):
            edges = cv2.dilate(cv2.Canny(Lb, lo, hi), np.ones((3, 3), np.uint8))
            cnts, _ = cv2.findContours(255 - edges, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
            for c in cnts:
                a = cv2.contourArea(c)
                if a < 0.04 * h * w or a > 0.6 * h * w: continue
                hull = cv2.convexHull(c)
                if a / max(cv2.contourArea(hull), 1) < 0.9: continue
                mask = np.zeros((h, w), np.uint8); cv2.drawContours(mask, [c], -1, 255, -1)
                mean, sd = cv2.meanStdDev(L, mask=mask)
                if mean[0][0] < 100 or sd[0][0] > 25: continue
                ap = cv2.approxPolyDP(hull, 0.04 * cv2.arcLength(hull, True), True)
                if len(ap) != 4: continue
                if cv2.contourArea(ap) / cv2.contourArea(hull) < 0.9: continue
                if best is None or a > best[0]: best = (a, ap.reshape(4, 2).astype(np.float32))
    if best is None: return None
    q = best[1]
    # shrink 6% toward centroid so text stays off the box edges
    q = q + (q.mean(0) - q) * 0.06
    s = q.sum(1); d = np.diff(q, axis=1).ravel()
    return np.array([q[s.argmin()], q[d.argmin()], q[s.argmax()], q[d.argmax()]], np.float32)

def render_label(lines, W, H, rng):
    im = Image.new('RGB', (W, H), (255, 255, 255)); dr = ImageDraw.Draw(im)
    ink = rng.choice([(20, 20, 20), (10, 30, 90), (120, 20, 20), (30, 70, 40)]); center = rng.random() < 0.4
    pad = int(W * 0.08); maxw = W - 2 * pad
    sizes = []
    for k, ln in enumerate(lines):
        f = FONTB if k == 0 else FONT
        sz = int(H * (0.13 if k == 0 else 0.07))
        while sz > 8 and dr.textlength(ln, font=ImageFont.truetype(f, sz)) > maxw: sz -= 1
        sizes.append((ln, f, sz))
    total = sum(sz * 1.45 for _, _, sz in sizes); y = max(pad, (H - total) / 2)
    for ln, f, sz in sizes:
        fnt = ImageFont.truetype(f, sz); x = (W - dr.textlength(ln, font=fnt)) / 2 if center else pad
        dr.text((x, y), ln, font=fnt, fill=ink); y += sz * 1.45
    return im

def compose(s):
    bgp = os.path.join(BG, s.get('bg_id', s['id']) + '.jpg'); img = cv2.imread(bgp)
    q = find_face(img)
    if q is None: return None
    rng = random.Random(s['id'])
    wq = (np.linalg.norm(q[1] - q[0]) + np.linalg.norm(q[2] - q[3])) / 2
    hq = (np.linalg.norm(q[3] - q[0]) + np.linalg.norm(q[2] - q[1])) / 2
    if wq < 150 or hq < 100 or not (0.35 < hq / wq < 2.8): return None
    for k in range(4):  # corner angles must be near-rectangular
        u, v = q[(k - 1) % 4] - q[k], q[(k + 1) % 4] - q[k]
        ang = np.degrees(np.arccos(np.dot(u, v) / (np.linalg.norm(u) * np.linalg.norm(v))))
        if not 60 < ang < 120: return None
    W = 900; H = int(W * hq / wq)
    lab = np.array(render_label(s['stamp_lines'], W, H, rng).filter(ImageFilter.GaussianBlur(0.8)), np.float32)[:, :, ::-1] / 255
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [W, 0], [W, H], [0, H]]), q)
    warp = cv2.warpPerspective(lab, M, (img.shape[1], img.shape[0]), flags=cv2.INTER_AREA, borderValue=(1.0, 1.0, 1.0))
    out = (img.astype(np.float32) * warp).clip(0, 255).astype(np.uint8)
    cv2.imwrite(os.path.join(OUT, s['id'] + '.jpg'), out, [cv2.IMWRITE_JPEG_QUALITY, 88])
    s['face_quad'] = q.round(1).tolist(); s['face_px'] = [round(wq), round(hq)]
    return s

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('cmd'); ap.add_argument('--start', type=int, default=0)
    ap.add_argument('--count', type=int, default=10); ap.add_argument('--threads', type=int, default=4); ap.add_argument('--variants', type=int, default=1); a = ap.parse_args()
    os.makedirs(BG, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    if a.cmd == 'gen':
        with cf.ThreadPoolExecutor(a.threads) as ex:
            for r in ex.map(gen_one, range(a.start, a.start + a.count)): print(*r, flush=True)
    elif a.cmd == 'compose':
        # V label variants per background: variant 0 = the background's own spec; others reuse the same photo with a
        # different seeded label (different product, dates, script). Truth is always the drawn text.
        review = {}
        rp = os.path.join(HERE, 'bg_review.json')
        if os.path.exists(rp): review = json.load(open(rp))
        recs = []
        for f in sorted(os.listdir(BG)):
            b = int(f[4:7]); base = full_spec(b)
            for v in range(a.variants):
                s = dict(base) if v == 0 else full_spec(10000 + b * 32 + v)
                s['id'] = f'mm2-{b:03d}-{v:02d}'; s['bg_id'] = sid(b); s['bg_prompt'] = base['bg_prompt']; s['variant'] = v
                for k in ('scene', 'light', 'box'): s[k] = base[k]
                if review and not review.get(sid(b), {}).get('ok'):
                    recs.append({'id': s['id'], 'bg_id': sid(b), 'usable': False, 'reason': review.get(sid(b), {}).get('note', 'not reviewed')}); continue
                c = compose(s)
                if c: c['usable'] = bool(review.get(sid(b), {}).get('ok')); c['text_rendered_correctly'] = c['usable']
                recs.append(c if c else {'id': s['id'], 'bg_id': sid(b), 'usable': False, 'reason': 'no face quad'})
        with open(SPECS, 'w') as fo:
            for r in recs: fo.write(json.dumps(r, ensure_ascii=False) + '\n')
        print('composed', sum(1 for r in recs if 'face_quad' in r), 'usable', sum(1 for r in recs if r.get('usable')), 'of', len(recs))

if __name__ == '__main__':
    main()
