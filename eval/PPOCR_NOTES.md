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

## Step 3: memory fix (Dec 8 ~04:08 HKT)
- Root cause (read esearch-ocr 8.5.2 dist): det crops every box via `H(src)` = a new canvas the size of the whole photo per box, so memory = photo area × boxes (599 boxes at 1600 px). In node the napi canvases are never collected in time; in Chrome the same pattern showed a 6 GB renderer.
- Fix in `src/lib/ppocrCore.ts` (used by both the app worker and the eval runner): `ringCanvas` (3 reused canvases via setOCREnv; every esearch canvas use is synchronous, ≤2 live), `capBoxes` (drop boxes with short side < 8 px, keep 80 largest), rec in chunks of 8, own row/column line order, photo side 1280.
- App: PP-OCR now runs in `src/lib/ppocr.worker.ts`; `ppocr.ts` terminates the worker on error / 45 s timeout and after 30 s idle; any failure returns '' and the Tesseract answer stands.
- Repro (/tmp/eso/diag5.mjs) on off-ingredients-en-0656133875284: peak RSS 895 MB at 1280 (550 boxes found, 80 read, 4.7 s), 1035 MB at 1600; was > 5 GB (killed).
- Headless Chrome (scripts/ppocr-smoke.mjs now samples Chrome RSS; arg 3 uploads a file): same photo, largest Chrome process 937 MB, all Chrome processes 1.7 GB, page alive, 378 chars. Sample 0: 748 MB.
- Side A/B on 40 hard stamps (capped): 1280 px 21/40 dates in text, 1600 px 20/40, old uncapped 1600 20/40; 1280 is faster (median 1.7 s vs 2.2 s). Ship 1280.
- Eval runner: eval/eso_eval.mjs (copy of /workspace/lumen-fixes/eso_eval.mjs; needs /tmp/eso node_modules + models). MODEL `v5` = capped pipeline → out/<set>-ppv5c_sN_raw.jsonl (records boxes/kept/rssMB); `v5raw` = old uncapped → ppv5.
- Full capped rerun of main+hard(all 500)+mm started 04:08: `/workspace/lumen-fixes/runall_capped.sh` (6 slots), logs /tmp/eso/capped_*.log, ALLDONE in /tmp/eso/capped_done.log. Then use `--pp ppv5c` in place of ppv5 in the run.mjs commands.
- Old uncapped main shards stopped at 2018+/2221 (superseded; the shipped pipeline is the capped one).
- 04:12: capped run main 1016/2221, 0 errors. run.mjs now counts a crashed/failed PP read as an empty second read (not dropped). Old uncapped hard-tessppv5 / mm-ppv5 / mm-tessppv5 moved to eval/out/uncapped/. When ALLDONE:
  `for s in main hard mm; do node eval/run.mjs --set $s --variant tesspp --pp ppv5c --base v2 --gate --tag tessppv5 --workers 1; node eval/run.mjs --set $s --variant ppocr --pp ppv5c --tag ppv5 --workers 1; done` (tags kept so report.py/plot.py work), then score/report/plot/build_results, then prose.
- 04:20: capped main 1345/2221, 0 errors, ~65 img/min with 6 slots (hard, mm follow in the same slots; ETA ≈ 04:50). Next run: wait for /tmp/eso/capped_done.log ALLDONE, then the run.mjs loop above, score/report/plot/build_results, then rewrite prose: RESULTS.template.md lines 3, 11, 74, 94, 98-100 (section "Stamp reader prototype" → "PP-OCR second read (shipped)"), README table row ~210, docs/devpost.md line 65; then smoke (`npx vite preview --port 47298 --strictPort`; `node scripts/ppocr-smoke.mjs http://127.0.0.1:47298/ 0 [img]`), merge to main, deploy.
- 04:5x: capped runs done: main 2221 / hard 500 / mm 324, **0 crashes, 0 errors**; 109 real photos hit the 80-box cap (max 611 boxes found); max node RSS after an image 1454 MB (process reused for 40 images). Scored (commit 2dfa128). Headlines (Wilson 95%): real allergen recall 58.4% [55.4–61.4] → 78.9% [76.3–81.2] (821/1041); zh 42.7 → 79.3% (n=164); text-cleaned false alert 1.5 → 3.3%; zh ingredient CER 0.70 → 0.15 (PP text alone); dot-matrix+embossed+inkjet stamps 0/198 → 27/198 (13.6% [9.5–19.1]); all stamps 12 → 66/260; mm expiry 265 → 309/324, wrong dates 6 → 0. Gate fires on every real photo (food photos have no expiry) and 278/324 mm. Next: prose.
