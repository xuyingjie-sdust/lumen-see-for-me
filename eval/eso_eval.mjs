// PP-OCR via esearch-ocr through src/lib/ppocrCore.ts (canvas ring, box cap, chunked rec, own line order — same as the app worker)
// MODEL v5 = capped pipeline (tag ppv5c), v5raw = old uncapped engine.ocr at 1600 px (tag ppv5). SIDE env overrides PP_LIMITS.maxSide.
// PP-OCR via esearch-ocr (the library the app would ship) + onnxruntime-node. Writes eval/out/<set>-<tag>_raw.jsonl
import { createRequire } from 'node:module';
import { readFileSync, existsSync, appendFileSync, writeFileSync, unlinkSync } from 'node:fs';
const require = createRequire('/tmp/eso/package.json');
const ocr = require('esearch-ocr');
const { createCanvas, ImageData } = require('@napi-rs/canvas');
const ort = createRequire('/workspace/lumen-see-for-me/package.json')('onnxruntime-node');
const sharp = createRequire('/workspace/lumen-see-for-me/package.json')('sharp');
const [SET, MODEL0, LIMIT, SHARD, NSHARD] = process.argv.slice(2);
const RAW = MODEL0 === 'v5raw';
const MODEL = RAW ? 'v5' : MODEL0;
const jiti = createRequire('/workspace/lumen-see-for-me/package.json')('jiti').createJiti(import.meta.url);
const core = await jiti.import('/workspace/lumen-see-for-me/src/lib/ppocrCore.ts');
const SIDE = RAW ? 1600 : Number(process.env.SIDE ?? core.PP_LIMITS.maxSide);
const R = '/workspace/lumen-see-for-me/eval';
const M = { v5: ['m_ppocr_v5_mobile/ppocr_v5_mobile_det.onnx', 'm_ppocr_v5_mobile/ppocr_v5_mobile_rec.onnx', 'm_ppocr_v5_mobile/ppocrv5_dict.txt'], v4: ['m_ch/ppocr_det.onnx', 'm_ch/ppocr_rec.onnx', 'm_ch/ppocr_keys_v1.txt'] }[MODEL];
ocr.setOCREnv({ canvas: RAW ? (w, h) => createCanvas(w, h) : core.ringCanvas((w, h) => createCanvas(w, h)), imageData: (d, w, h) => new ImageData(d, w, h) });
const engine = await ocr.init({
  ort, ortOption: { intraOpNumThreads: 1, interOpNumThreads: 1 },
  det: { input: readFileSync('/tmp/eso/' + M[0]), ...(process.env.RATIO ? { ratio: Number(process.env.RATIO) } : {}) },
  rec: { input: readFileSync('/tmp/eso/' + M[1]), decodeDic: readFileSync('/tmp/eso/' + M[2], 'utf8'), optimize: { space: MODEL !== 'v5' } },
});
const rd = (p) => readFileSync(p, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
let recs = SET === 'hard' ? rd(`${R}/hard/labels.jsonl`).filter((r) => !process.env.STAMPS || r.kind === 'stamp').map((r) => [r.id, `${R}/hard/images/${r.id}.jpg`])
  : SET === 'mm' ? rd(`${R}/minimax/synth2_specs.jsonl`).filter((r) => r.usable).map((r) => [r.id, `${R}/minimax/images2/${r.id}.jpg`])
  : rd(`${R}/manifest.jsonl`).map((r) => [r.id, `${R}/images/${r.id}.jpg`]);
if (NSHARD) recs = recs.filter((_, i) => i % Number(NSHARD) === Number(SHARD));
const out = `${R}/out/${SET}-pp${MODEL}${RAW ? '' : 'c'}${process.env.TAG ?? ''}_raw.jsonl`;
const inflight = out + '.inflight';
if (existsSync(inflight)) {
  // the previous process died on this image (OOM kill): record it as a crash and move on
  const id = readFileSync(inflight, 'utf8').trim();
  const prior = existsSync(out) ? rd(out).map((r) => r.id) : [];
  if (id && !prior.includes(id)) appendFileSync(out, JSON.stringify({ id, error: 'crashed (out of memory)' }) + '\n');
  unlinkSync(inflight);
}
const done = new Set(existsSync(out) ? rd(out).map((r) => r.id) : []);
recs = recs.filter(([id, p]) => existsSync(p) && !done.has(id));
if (LIMIT && LIMIT !== 'all') recs = recs.slice(0, Number(LIMIT));
for (const [id, p] of recs) {
  writeFileSync(inflight, id);
  try {
    const { data, info } = await sharp(p).resize({ width: SIDE, height: SIDE, fit: 'inside', withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); // same cap as src/lib/ppocr.ts
    const img = new ImageData(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), info.width, info.height);
    const t0 = performance.now();
    let text, extra = {};
    if (RAW) {
      const res = await engine.ocr(img);
      text = res.columns.flatMap((c) => c.parragraphs.flatMap((pg) => pg.src.map((l) => l.text))).join('\n');
    } else {
      const r = await core.readCapped(engine, img);
      text = r.text; extra = { boxes: r.boxes, kept: r.kept, side: SIDE };
    }
    const ms = Math.round(performance.now() - t0);
    appendFileSync(out, JSON.stringify({ id, text, ms, ...extra, rssMB: Math.round(process.memoryUsage().rss / 1e6) }) + '\n');
  } catch (e) {
    appendFileSync(out, JSON.stringify({ id, error: String(e) }) + '\n');
  }
}
if (existsSync(inflight)) unlinkSync(inflight);
console.log('done', SET, MODEL0, recs.length);
