#!/usr/bin/env python3
"""Download every image listed in eval/manifest.jsonl into eval/images/.

Images are not committed (size + licence attribution lives in the manifest).
Re-running skips files already present. Long side is capped at 2000 px.
Usage: python3 eval/download.py [--only commons|off]
"""
import json, os, sys, time, io, urllib.request, concurrent.futures as cf
from PIL import Image, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(HERE, 'images')
UA = {'User-Agent': 'LumenEval/1.0 (https://github.com/xuyingjie-sdust/lumen-see-for-me)'}
os.makedirs(IMG, exist_ok=True)
only = sys.argv[2] if len(sys.argv) > 2 and sys.argv[1] == '--only' else None

def fetch(rec):
    dest = os.path.join(IMG, rec['id'] + '.jpg')
    if os.path.exists(dest):
        return 'skip'
    for attempt in range(5):
        try:
            data = urllib.request.urlopen(urllib.request.Request(rec['image_url'], headers=UA), timeout=60).read()
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert('RGB')
            im.thumbnail((2000, 2000))
            im.save(dest, quality=90)
            return 'ok'
        except Exception as e:  # noqa: BLE001
            err = e
            time.sleep(2 * (attempt + 1) + (10 if '429' in str(e) else 0))
    return f'fail {err}'

recs = [json.loads(l) for l in open(os.path.join(HERE, 'manifest.jsonl'))]
commons = [r for r in recs if r['source'] == 'Wikimedia Commons']
off = [r for r in recs if r['source'] == 'Open Food Facts']
stats = {}
if only in (None, 'off'):
    with cf.ThreadPoolExecutor(6) as ex:
        for rec, res in zip(off, ex.map(fetch, off)):
            stats[res.split()[0]] = stats.get(res.split()[0], 0) + 1
            if res.startswith('fail'):
                print(rec['id'], res, flush=True)
if only in (None, 'commons'):
    for rec in commons:  # Wikimedia asks bots to go slowly
        res = fetch(rec)
        stats[res.split()[0]] = stats.get(res.split()[0], 0) + 1
        if res.startswith('fail'):
            print(rec['id'], res, flush=True)
        if res == 'ok':
            time.sleep(1.0)
print(stats)
