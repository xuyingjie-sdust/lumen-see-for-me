# PP-OCR + medicine-cue work log (resume here)

Started 8 Dec 03:12 HKT. Each step commits and pushes.

## Step 1: food photos called medicine (29/2042 on main 84078bf)
- status: in progress

## Step 2: PP-OCR on the real set
- branch `ppocr-wip` (f104414) has src/lib/ppocr.ts, secondRead.ts, App wiring; models NOT committed.
- model files: eSearch-OCR release 4.0.0 `ppocr_v5_mobile.zip` -> public/models/ppocr/{det.onnx,rec.onnx,dict.txt} (4.7 MB + 16.5 MB + 74 KB). Local copy /tmp/eso/m_ppocr_v5_mobile.
- eval runner: /workspace/lumen-fixes/eso_eval.mjs <set> v5 all <shard> <nshards> (TAG=_sN env), resumable; writes eval/out/<set>-ppv5<TAG>_raw.jsonl; images capped at 1600 px like the app.
- partial: hard stamps 160/260 done (tess 6/160 exact, tess+pp 44/160).

## Step 1 done (food→medicine regression), Dec 9
- extract.ts `hasMedicineCue`: false if any ingredient/nutrition/supplement-facts/serving cue; else true if (dosage form or strength) + dosing word, or pack wording ("28 Tablets", "500 mg Capsules", "Tablets 200 mg", "each tablet contains", "oral use"), or knownDrug + form/strength.
- analyze.ts: knownDrug ignores nutrient-type names (FOOD_ALSO: vitamin, calcium, iron, ...); a nutrient name still counts with 规格/用法用量/片剂. Chinese cue no longer fires on a bare 片 (薯片/脆片).
- Real set (main, cached pipeline OCR): food→medicine 29/2042 → 2/2042 (both are tablet supplements); medicine recognised 32/111 → 29/111. mm: no kind/expiry change except none (0 diffs vs before the edit).
- Caveat: the cues were tuned while looking at these same real photos.
- Next: step 2, PP-OCR real-set run: `cd /tmp/eso && TAG=_sN /workspace/lumen-fixes/runshard.sh main v5 all N 6`.

## Step 2 progress (branch ppocr-ship = main + ppocr-wip merged)
- Gate `wantsSecondRead` (src/lib/secondRead.ts): never in low-memory mode; runs for Chinese text, no/low-confidence/month-only expiry, or an empty first read. eval `--gate` applies it.
- eval: `node eval/run.mjs --set <s> --variant tesspp --pp ppv5 --base v2 --gate --tag tessppv5 --workers 1` (merges sharded raw files). `ppv5` alone: `--variant ppocr --pp ppv5 --tag ppv5`.
- hard stamps (n=260): expiry exact 12 → 68; confident wrong 0 → 4; false expired 0 → 0; alert when due 8 → 47 of 178. Second read median 4.1 s after shutter (TTFA unchanged, first answer is Tesseract).
- Raw OCR: eval/out/{main-ppv5_s0..5,hard-ppv5_s0..3,mm-ppv5}_raw.jsonl (mm done 324). main shards resume with `cd /tmp/eso && TAG=_sN /workspace/lumen-fixes/runshard.sh main v5 all N 6` (≈2.4 GB RAM each; 6 shards + anything else OOMs at 15.6 GB).
- 03:50 models committed on ppocr-ship (public/models/ppocr det/rec/dict + NOTICE + Apache text; root NOTICE). Smoke: `npx vite preview --port 47298 --strictPort` then `node scripts/ppocr-smoke.mjs http://127.0.0.1:47298/ 0` (prints secondRead chars). First smoke: models fetched 200, but the tab died while the box was full of eval shards; rerun when shards are done and check renderer memory (an OOM kill showed a 6 GB Chrome renderer).
- mm (n=324): v2 vs tess+ppv5 gated: allergens 219→250 of 252, expiry exact 265→309, confident wrong 6→0, false expired 2→0, alert when due 183→214 of 229.
- main shards: use runshard2.sh (fresh process per 40 images): `cd /tmp/eso && TAG=_sN nohup /workspace/lumen-fixes/runshard2.sh main v5 N 6 &`.
- 04:00 report.py/plot.py now render 3 columns: pipeline (before) / v2 (rules fixes) / tessppv5 (+PP-OCR, gated); CER rows in col 3 use `ppv5` (PP text alone). Remaining: finish main shards (~1714/2221 at 04:00), then:
  `node eval/run.mjs --set main --variant tesspp --pp ppv5 --base v2 --gate --tag tessppv5 --workers 1; node eval/run.mjs --set main --variant ppocr --pp ppv5 --tag ppv5 --workers 1`
  then `node eval/score.mjs && python3 eval/report.py && python3 eval/plot.py && python3 eval/build_results.py`, edit RESULTS.template.md prose / README / docs/devpost.md, smoke test, merge ppocr-ship → main, deploy gh-pages.
  Optional: hard degraded half (240) has no PP raw yet (shards were STAMPS-only).
- 04:10 **Ship blocker found:** some real photos make esearch-ocr PP-OCR blow past 5 GB RSS (e.g. off-ingredients-en-0656133875284, 1200×1600 after the cap, dense small text → 362 det boxes). At 1600 px it dies inside det postprocess; at 960 px det is fine but rec grows past 5 GB after ~80 boxes. In a browser tab that is a crash. eso_eval.mjs now writes `<out>.inflight` and records a crashed image as `{"error":"crashed (out of memory)"}` on restart; count those before shipping. Fix ideas: cap det boxes (use engine.det → filter tiny boxes, keep ≤N largest → engine.rec, then order lines by y/x ourselves), smaller det side, or run PP-OCR in a Worker so a blow-up kills the worker, not the page. /tmp/eso/diag.mjs, diag2.mjs reproduce it (watch RSS, kill at 5 GB).
