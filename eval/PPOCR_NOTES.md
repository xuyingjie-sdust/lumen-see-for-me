# PP-OCR + medicine-cue work log (resume here)

Started 8 Dec 03:12 HKT. Each step commits and pushes.

## Step 1: food photos called medicine (29/2042 on main 84078bf)
- status: in progress

## Step 2: PP-OCR on the real set
- branch `ppocr-wip` (f104414) has src/lib/ppocr.ts, secondRead.ts, App wiring; models NOT committed.
- model files: eSearch-OCR release 4.0.0 `ppocr_v5_mobile.zip` -> public/models/ppocr/{det.onnx,rec.onnx,dict.txt} (4.7 MB + 16.5 MB + 74 KB). Local copy /tmp/eso/m_ppocr_v5_mobile.
- eval runner: /workspace/lumen-fixes/eso_eval.mjs <set> v5 all <shard> <nshards> (TAG=_sN env), resumable; writes eval/out/<set>-ppv5<TAG>_raw.jsonl; images capped at 1600 px like the app.
- partial: hard stamps 160/260 done (tess 6/160 exact, tess+pp 44/160).
