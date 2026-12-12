#!/usr/bin/env node
// Headless Lumen eval: OCR (tesseract.js, same settings as the app) + rules (src/lib/analyze.ts)
// + YOLOv8n via onnxruntime-node (same decode as the app). Writes one JSON line per image.
//
//   node eval/run.mjs --set main|hard --variant pipeline|baseline|prep [--workers 7] [--limit N] [--filter re]
//   node eval/run.mjs --set main --variant pipeline --src /tmp/lumen-v1 --tag v1 --reuse   (previous release, same OCR text)
//
// variant pipeline : what the app does after capture: OCR on the whole photo -> normalizeOcr -> analyzeLabel
// variant baseline : the same raw OCR text, naive keyword rules (no normalisation, no labelled-date logic)
// variant sparse   : eval-only prototype: app OCR pass + a second PSM SPARSE_TEXT pass (stamps); proposed fix.
// variant v2       : the app after the Dec 8 fixes: first pass; when needsSparsePass() (src/lib/ocrPasses.ts)
//                    the app runs a second SPARSE_TEXT pass, so the cached sparse text/time is used (or OCR'd live).
// variant prep     : eval-only preprocessing prototype (grayscale, contrast stretch, upscale small images)
//                    before the same pipeline. Proposed app fix; see eval/FINDINGS.md.
// Baseline reuses pipeline OCR text when out/<set>-pipeline.jsonl exists, so both see identical OCR.
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import os from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const require = createRequire(import.meta.url);
const { createJiti } = require('jiti');
const jiti = createJiti(import.meta.url);
// --src lets the same harness score an older checkout (e.g. a git worktree of the previous release)
const srcRoot = process.argv.includes('--src') ? resolve(process.argv[process.argv.indexOf('--src') + 1]) : root;
const { analyzeLabel } = await jiti.import(resolve(srcRoot, 'src/lib/analyze.ts'));
const { needsSparsePass } = await jiti.import(resolve(srcRoot, 'src/lib/ocrPasses.ts'));
const { decodeYoloDetections, letterbox } = await jiti.import(resolve(root, 'src/framing/yoloDecode.ts'));
const { createWorker, PSM } = await import('tesseract.js');
const sharp = (await import('sharp')).default;

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, arr) => {
    if (cur.startsWith('--')) acc.push([cur.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
    return acc;
  }, []),
);
const SET = args.set ?? 'main';
const VARIANT = args.variant ?? 'pipeline';
const TAG = args.tag ?? VARIANT;
const WORKERS = Number(args.workers ?? Math.max(1, os.cpus().length - 1));
export const TODAY = { year: 2026, month: 12, day: 7 };
export const ALLERGIES = ['peanut', 'milk', 'egg', 'gluten'];

const readJsonl = (p) => readFileSync(resolve(here, p), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
// set mm = MiniMax-synth composites (eval/minimax/), usable ones only
const records =
  SET === 'hard' ? readJsonl('hard/labels.jsonl') : SET === 'mm' ? readJsonl('minimax/synth2_specs.jsonl').filter((r) => r.usable) : readJsonl('manifest.jsonl');
const imgPath = (r) =>
  SET === 'hard' ? resolve(here, 'hard/images', `${r.id}.jpg`) : SET === 'mm' ? resolve(here, 'minimax/images2', `${r.id}.jpg`) : resolve(here, 'images', `${r.id}.jpg`);

mkdirSync(resolve(here, 'out'), { recursive: true });
const outFile = resolve(here, 'out', `${SET}-${TAG}.jsonl`);
const done = new Set(
  existsSync(outFile) ? readFileSync(outFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).id) : [],
);
let todo = records.filter((r) => existsSync(imgPath(r)) && !done.has(r.id));
if (args.filter) todo = todo.filter((r) => new RegExp(args.filter).test(r.id));
if (args.limit) todo = todo.slice(0, Number(args.limit));

// ---------- naive baseline rules ----------
const NAIVE_ALLERGENS = {
  peanut: ['peanut', '花生'],
  milk: ['milk', '牛奶'],
  egg: ['egg', '鸡蛋'],
  gluten: ['wheat', 'gluten', '小麦'],
};
function naive(raw) {
  const low = raw.toLowerCase();
  const matched = Object.entries(NAIVE_ALLERGENS)
    .filter(([, words]) => words.some((w) => low.includes(w)))
    .map(([id]) => id);
  const d = /(\d{4})[./-](\d{1,2})[./-](\d{1,2})/.exec(raw);
  const expiry = d ? `${d[1]}-${d[2].padStart(2, '0')}-${d[3].padStart(2, '0')}` : null;
  let status = null;
  if (expiry) {
    const days = Math.round((Date.UTC(+d[1], +d[2] - 1, +d[3]) - Date.UTC(2026, 11, 7)) / 86400000);
    status = days < 0 ? 'expired' : days <= 7 ? 'soon' : 'ok';
  }
  const dose = /\d+(?:\.\d+)?\s?(?:mg|mcg|µg|g|ml)\b/i.exec(raw)?.[0] ?? /一次\s*\d+\s*[片粒].{0,3}一日\s*\d+\s*次/.exec(raw)?.[0] ?? null;
  const alerts = [...(status && status !== 'ok' ? [status] : []), ...(matched.length ? ['allergen'] : [])];
  const prices = (raw.match(/[¥￥$€£]\s?\d+(?:[.,]\d{1,2})?|\d+(?:\.\d{1,2})?\s?元/g) ?? []).length;
  const kind = /\bmg\b|片|胶囊|tablet|capsule/i.test(raw) ? 'medicine' : prices >= 2 ? 'menu' : 'unknown';
  return { kind, matched, alerts, expiry, status, dose, prices, title: null };
}

function fromResult(r) {
  const pad = (n) => String(n).padStart(2, '0');
  return {
    kind: r.kind,
    couldNotRead: r.couldNotRead,
    matched: r.matchedAllergens.map((h) => h.id),
    present: r.presentAllergens.map((h) => h.id),
    alerts: r.alerts.map((a) => a.id),
    expiry: r.expiry ? `${r.expiry.date.year}-${pad(r.expiry.date.month)}-${pad(r.expiry.date.day)}` : null,
    status: r.expiry?.status ?? null,
    expirySource: r.expiry?.source ?? null,
    expiryConfidence: r.expiry?.confidence ?? null,
    expiryPrecision: r.expiry?.precision ?? null,
    dose: r.fields.find((f) => f.id === 'dose')?.value ?? null,
    spec: r.fields.find((f) => f.id === 'spec')?.value ?? null,
    dosages: r.dosages,
    prices: r.prices.length,
    title: r.title,
    firstSpeech: r.speechZh.slice(0, 80),
  };
}

// ---------- YOLO (low-memory + full mode both run it during framing) ----------
let yolo = null;
async function loadYolo() {
  const ort = require('onnxruntime-node');
  const session = await ort.InferenceSession.create(resolve(root, 'public/models/yolov8n.onnx'), {
    intraOpNumThreads: 1,
  });
  return { ort, session };
}
async function runYolo(file) {
  const t0 = performance.now();
  const meta = await sharp(file).metadata();
  const fit = letterbox(meta.width, meta.height, 640);
  const { data } = await sharp(file)
    .resize(fit.nw, fit.nh)
    .extend({ top: fit.padY, bottom: 640 - fit.nh - fit.padY, left: fit.padX, right: 640 - fit.nw - fit.padX, background: '#808080' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const plane = 640 * 640;
  const input = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i += 1) {
    input[i] = data[i * 3] / 255;
    input[plane + i] = data[i * 3 + 1] / 255;
    input[2 * plane + i] = data[i * 3 + 2] / 255;
  }
  const { ort, session } = yolo;
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, 640, 640]) });
  const res = out[session.outputNames[0]];
  const boxes = decodeYoloDetections({ data: res.data, dims: res.dims }, fit);
  const ms = performance.now() - t0;
  const big = boxes.filter((b) => (b.w * b.h) / (meta.width * meta.height) >= 0.15);
  return { n: boxes.length, nBig: big.length, ms: Math.round(ms), best: boxes[0]?.conf ?? 0 };
}

async function prep(file) {
  const meta = await sharp(file).metadata();
  const long = Math.max(meta.width, meta.height);
  let img = sharp(file).grayscale().normalise({ lower: 1, upper: 99 });
  if (long < 1600) img = img.resize({ width: meta.width >= meta.height ? 1600 : null, height: meta.height > meta.width ? 1600 : null, kernel: 'lanczos3' });
  return img.sharpen({ sigma: 0.8 }).png().toBuffer();
}

// variant cap: the app's browser OCR downscales photos whose long edge is over CAP_PX (src/lib/ocrInput.ts)
const CAP_PX = Number(args.cap ?? 1280);
async function capped(file) {
  const meta = await sharp(file).metadata();
  if (Math.max(meta.width, meta.height) <= CAP_PX) return readFileSync(file);
  return sharp(file).flatten({ background: '#ffffff' }).resize({ width: CAP_PX, height: CAP_PX, fit: 'inside', kernel: 'lanczos3' }).png().toBuffer();
}

// ---------- OCR pool ----------
async function makeWorker() {
  const w = await createWorker('chi_sim+eng', 1, { langPath: resolve(root, 'public/tessdata'), gzip: true });
  await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: '1', user_defined_dpi: '300' });
  return w;
}

const pipelineOcr = new Map();
if (VARIANT === 'baseline' || VARIANT === 'sparse' || VARIANT === 'v2' || VARIANT === 'tesspp' || args.reuse) {
  const p = resolve(here, 'out', `${SET}-pipeline.jsonl`);
  if (existsSync(p)) for (const l of readFileSync(p, 'utf8').trim().split('\n')) { const j = JSON.parse(l); if (!j.error) pipelineOcr.set(j.id, j); }
}
// ppocr / tesspp: PP-OCR text from out/<set>-<pp>_raw.jsonl plus any sharded out/<set>-<pp>_s<N>_raw.jsonl.
// --pp ppocr = PP-OCRv3 via RapidOCR (eval-only); --pp ppv5 = PP-OCRv5 mobile via esearch-ocr, the shipped recognizer.
// --base v2: tesspp appends PP text to the shipped Tesseract read (out/<set>-v2.jsonl, incl. the sparse pass).
const ppOcr = new Map();
if (VARIANT === 'ppocr' || VARIANT === 'tesspp') {
  const pp = args.pp ?? 'ppocr';
  const files = readdirSync(resolve(here, 'out')).filter((f) => f === `${SET}-${pp}_raw.jsonl` || new RegExp(`^${SET}-${pp}_s\\d+_raw\\.jsonl$`).test(f));
  for (const f of files) for (const l of readFileSync(resolve(here, 'out', f), 'utf8').trim().split('\n')) { const j = JSON.parse(l); if (!j.error) ppOcr.set(j.id, j); }
  if (args.base === 'v2') {
    pipelineOcr.clear();
    for (const l of readFileSync(resolve(here, 'out', `${SET}-v2.jsonl`), 'utf8').trim().split('\n')) { const j = JSON.parse(l); if (!j.error) pipelineOcr.set(j.id, j); }
  }
  if (VARIANT === 'tesspp' && !pipelineOcr.size) throw new Error('tesspp needs out/<set>-pipeline.jsonl');
}
if (VARIANT === 'ppocr' || VARIANT === 'tesspp') todo = todo.filter((r) => ppOcr.has(r.id) && (VARIANT === 'ppocr' || pipelineOcr.has(r.id)));
const sparseOcr = new Map();
if (VARIANT === 'v2') {
  const p = resolve(here, 'out', `${SET}-sparse.jsonl`);
  if (existsSync(p)) for (const l of readFileSync(p, 'utf8').trim().split('\n')) { const j = JSON.parse(l); if (!j.error) sparseOcr.set(j.id, j); }
}

async function reanalyze() {
  // recompute pred from stored OCR text (after a scorer-side field was added); keeps timings and YOLO
  const rows = readFileSync(outFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const outRows = rows.map((r) => (r.error ? r : { ...r, pred: VARIANT === 'baseline' ? naive(r.text) : fromResult(analyzeLabel(r.text, { today: TODAY, allergies: ALLERGIES })) }));
  writeFileSync(outFile, outRows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  console.log('reanalyzed', outFile, outRows.length);
}
async function main() {
  if (args.reanalyze) return reanalyze();
  console.log(`${SET}/${VARIANT}: ${todo.length} to run, ${done.size} already done, ${WORKERS} workers`);
  if (VARIANT === 'pipeline' && !args.reuse) yolo = await loadYolo();
  const workers = await Promise.all(Array.from({ length: WORKERS }, makeWorker));
  let next = 0;
  let finished = 0;
  const started = performance.now();
  async function lane(w) {
    while (next < todo.length) {
      const rec = todo[next++];
      const file = imgPath(rec);
      try {
        let text, ocrMs, conf, ppMs;
        let secondPass = false;
        const cached = pipelineOcr.get(rec.id);
        if (VARIANT === 'ppocr' || VARIANT === 'tesspp') {
          const pp = ppOcr.get(rec.id);
          if (!pp) throw new Error('no ppocr text');
          if (VARIANT === 'ppocr') ({ text, ocrMs, conf } = { text: pp.text, ocrMs: pp.ms, conf: null });
          // shipped flow: the Tesseract answer is spoken first (TTFA unchanged); the PP-OCR read follows as an update
          else ({ text, ocrMs, conf, ppMs } = { text: `${cached.text}\n${pp.text}`, ocrMs: cached.ocr_ms, conf: cached.conf, ppMs: pp.ms });
        } else if (VARIANT === 'v2') {
          let first = cached;
          if (!first) {
            await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
            const t0 = performance.now();
            const { data } = await w.recognize(readFileSync(file));
            first = { text: data.text ?? '', ocr_ms: Math.round(performance.now() - t0), conf: data.confidence };
          }
          ({ text, ocrMs, conf } = { text: first.text, ocrMs: first.ocr_ms, conf: first.conf });
          if (needsSparsePass(first.text)) {
            const sp = sparseOcr.get(rec.id);
            if (sp) ({ text, ocrMs } = { text: sp.text, ocrMs: sp.ocr_ms });
            else {
              await w.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
              const t0 = performance.now();
              const { data } = await w.recognize(readFileSync(file));
              await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
              ocrMs = first.ocr_ms + Math.round(performance.now() - t0);
              text = (data.text ?? '').trim() ? `${first.text}\n${data.text}` : first.text;
            }
            secondPass = true;
          }
        } else if (VARIANT === 'cap') {
          const input = await capped(file);
          await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
          const t0 = performance.now();
          const { data } = await w.recognize(input);
          const first = data.text ?? '';
          text = first;
          conf = data.confidence;
          ocrMs = Math.round(performance.now() - t0);
          if (needsSparsePass(first)) {
            await w.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
            const t1 = performance.now();
            const sp = await w.recognize(input);
            await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
            ocrMs += Math.round(performance.now() - t1);
            text = (sp.data.text ?? '').trim() ? first + '\n' + sp.data.text : first;
            secondPass = true;
          }
        } else if (VARIANT === 'sparse') {
          // eval-only prototype: the app's SINGLE_BLOCK pass (cached) + a second SPARSE_TEXT pass for isolated stamps
          if (!cached) throw new Error('sparse needs out/<set>-pipeline.jsonl');
          await w.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
          const t0 = performance.now();
          const { data } = await w.recognize(readFileSync(file));
          ocrMs = cached.ocr_ms + Math.round(performance.now() - t0);
          text = `${cached.text}\n${data.text ?? ''}`;
          conf = cached.conf;
        } else if ((VARIANT === 'baseline' || args.reuse) && cached) {
          ({ text, ocrMs, conf } = { text: cached.text, ocrMs: cached.ocr_ms, conf: cached.conf });
        } else {
          const input = VARIANT === 'prep' ? await prep(file) : readFileSync(file);
          const t0 = performance.now();
          const { data } = await w.recognize(input);
          ocrMs = Math.round(performance.now() - t0);
          text = data.text ?? '';
          conf = data.confidence;
        }
        const t1 = performance.now();
        const pred = VARIANT === 'baseline' ? naive(text) : fromResult(analyzeLabel(text, { today: TODAY, allergies: ALLERGIES }));
        const analyzeMs = Math.round((performance.now() - t1) * 100) / 100;
        const yoloRes = yolo ? await runYolo(file) : VARIANT === 'v2' ? (cached?.yolo ?? null) : null;
        const row = {
          id: rec.id, set: SET, variant: TAG, text, conf, ocr_ms: ocrMs, analyze_ms: analyzeMs,
          // time from shutter to the first danger sentence being ready = OCR + rules (YOLO runs before the shutter)
          ttfa_ms: Math.round(ocrMs + analyzeMs), yolo: yoloRes, pred, ...(VARIANT === 'v2' || VARIANT === 'cap' ? { second_pass: secondPass } : {}), ...(ppMs != null ? { pp_ms: ppMs, second_read_ms: Math.round(ocrMs + ppMs + analyzeMs) } : {}),
        };
        appendFileSync(outFile, JSON.stringify(row) + '\n');
      } catch (err) {
        appendFileSync(outFile, JSON.stringify({ id: rec.id, set: SET, variant: TAG, error: String(err) }) + '\n');
      }
      finished += 1;
      if (finished % 25 === 0) {
        const rate = finished / ((performance.now() - started) / 1000);
        console.log(`${finished}/${todo.length}  ${rate.toFixed(2)} img/s`);
      }
    }
  }
  await Promise.all(workers.map(lane));
  await Promise.all(workers.map((w) => w.terminate()));
  console.log('done', outFile);
}
await main();
