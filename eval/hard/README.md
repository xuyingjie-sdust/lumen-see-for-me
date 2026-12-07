# eval/hard: synthetic degradations (NOT real photos)

Everything in this folder is **synthetic**. `labels.jsonl` (500 rows) is produced by `eval/make_hard.py` (seed 20261208) from real, labelled images in `eval/manifest.jsonl`:

- **240 "degraded"**: one programmatic degradation applied to a real labelled image (low light + noise, glare, perspective tilt 20–45°, cylinder warp, motion blur, finger occlusion, small-text downscale). Truth = the source image's truth, unchanged.
- **260 "stamp"**: an expiry / dose stamp is **rendered** (dot-matrix, embossed, inkjet, laser) onto a real package photo, then optionally degraded once. Truth = the exact date or dose drawn (`truth.stamp_text`, `truth.expiry`, `truth.status`).

Regenerate the images (about a minute, deterministic): `python3 eval/make_hard.py --seed 20261208 --n-degraded 240 --n-stamp 260` after `python3 eval/download.py`. Images are git-ignored (147 MB).

Always call these results "synthetic degradations". They are not a substitute for real photos taken by blind users, which this project does not have yet.

## Template for real photos

`real_photos_template.jsonl` shows the row format `run.mjs` / `score.mjs` expect for hand-labelled phone photos. When real photos exist, put them in `eval/real/<id>.jpg`, copy the row format, and report them as their own table, never mixed with synthetic ones.
