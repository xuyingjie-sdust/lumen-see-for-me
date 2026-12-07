#!/usr/bin/env node
// Score eval/out/*.jsonl against eval/manifest.jsonl and eval/hard/labels.jsonl.
// Writes eval/out/metrics.json (consumed by eval/plot.py and quoted in eval/RESULTS.md).
// Proportions: Wilson 95% interval. CER and latency: percentile bootstrap (2000 resamples, seeded).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const readJsonl = (p) => (existsSync(p) ? readFileSync(p, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const manifest = new Map(readJsonl(resolve(here, 'manifest.jsonl')).map((r) => [r.id, r]));
const hard = new Map(readJsonl(resolve(here, 'hard/labels.jsonl')).map((r) => [r.id, r]));
// MiniMax-synth composites: truth = the exact text drawn onto an image-01 background (eval/minimax/make_synth2.py)
const mmSynth = new Map(
  readJsonl(resolve(here, 'minimax/synth2_specs.jsonl'))
    .filter((r) => r.usable)
    .map((r) => [r.id, { ...r, kind: 'mm-synth', panel: 'mm-synth', truth: { name: r.name, strength: r.strength, dose: r.dose, allergens: r.allergens, expiry: r.expiry, status: r.status, style: r.box } }]),
);
const lookup = (set, id) => (set === 'hard' ? hard.get(id) : set === 'mm' ? mmSynth.get(id) : manifest.get(id));
// Words that, when present in OFF's own ingredients_text, show an allergen the OFF tags missed (see label_noise.json).
// Used only for the "text-cleaned" false-alert rate: a predicted allergen is not a false alert if its word is in the truth text.
const TEXT_WORDS = {
  peanut: /peanut|arachide|erdnuss|cacahu|pinda|花生/i,
  milk: /milk|lait|milch|leche|latte|melk|whey|casein|caseinate|lactose|butter|cream|cheese|yogh?urt|乳|奶|酪/i,
  egg: /\begg|oeuf|œuf|\beier?\b|huevo|\buovo|蛋/i,
  gluten: /wheat|gluten|barley|\brye\b|spelt|blé|weizen|gerste|trigo|frumento|tarwe|小麦|小麥|大麦|麦芽|麸/i,
};
const DEFAULT = ['peanut', 'milk', 'egg', 'gluten'];

// ---------- statistics ----------
export function wilson(k, n, z = 1.959964) {
  if (!n) return { k, n, p: null, lo: null, hi: null };
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { k, n, p: round(p), lo: round(Math.max(0, c - h)), hi: round(Math.min(1, c + h)) };
}
let seed = 20261208;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const quantile = (xs, q) => {
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  return s.length ? s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (pos - lo) : null;
};
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
function bootstrap(xs, stat = 'mean', B = 2000) {
  if (!xs.length) return { n: 0, value: null, lo: null, hi: null };
  const f = stat === 'mean' ? mean : (a) => quantile(a, stat === 'median' ? 0.5 : stat);
  const vals = [];
  for (let b = 0; b < B; b += 1) {
    const sample = Array.from({ length: xs.length }, () => xs[Math.floor(rand() * xs.length)]);
    vals.push(f(sample));
  }
  return { n: xs.length, value: round(f(xs)), lo: round(quantile(vals, 0.025)), hi: round(quantile(vals, 0.975)) };
}
const round = (x) => (x == null ? null : Math.round(x * 10000) / 10000);

// ---------- text ----------
const norm = (s) => (s ?? '').normalize('NFKC').toLowerCase().replace(/<[^>]+>/g, '').replace(/[\s_*]+/g, '');
/** Edit distance of `needle` against the best-matching substring of `hay` (free start/end gaps in hay). */
export function semiGlobal(needle, hay) {
  const n = needle.length;
  const m = hay.length;
  if (!n) return 0;
  let prev = new Uint32Array(m + 1); // row 0: 0 everywhere (free leading gap)
  let cur = new Uint32Array(m + 1);
  for (let i = 1; i <= n; i += 1) {
    cur[0] = i;
    const c = needle.charCodeAt(i - 1);
    for (let j = 1; j <= m; j += 1) {
      const sub = prev[j - 1] + (hay.charCodeAt(j - 1) === c ? 0 : 1);
      const del = prev[j] + 1;
      const ins = cur[j - 1] + 1;
      cur[j] = sub < del ? (sub < ins ? sub : ins) : del < ins ? del : ins;
    }
    [prev, cur] = [cur, prev];
  }
  let best = n;
  for (let j = 0; j <= m; j += 1) if (prev[j] < best) best = prev[j];
  return best;
}
export const cer = (truth, text) => {
  const t = norm(truth).slice(0, 600);
  return t.length ? Math.min(1, semiGlobal(t, norm(text)) / t.length) : null;
};
const normDose = (s) =>
  (s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[，,、]/g, ',')
    .replace(/micrograms?|mikrogramm|µg/g, 'mcg')
    .replace(/milligrams?/g, 'mg');
const numeric = (s) => normDose(s).match(/\d+(?:\.\d+)?(?:mcg|mg|g|ml|%)?/g) ?? [];

// ---------- per-record scoring ----------
function scoreRow(row) {
  const rec = lookup(row.set, row.id);
  if (!rec || row.error) return null;
  const p = row.pred;
  const t = rec.truth ?? {};
  const s = { id: row.id, category: rec.category, script: rec.script, panel: rec.panel ?? rec.kind, kind: rec.kind ?? 'real' };
  s.ttfa = row.ttfa_ms;
  if (row.second_read_ms != null) s.secondRead = row.second_read_ms;
  s.total = row.ttfa_ms + (row.yolo?.ms ?? 0);
  s.yolo = row.yolo ? row.yolo.n > 0 : null;
  if (t.allergens) {
    const traces = new Set(); // OFF traces are "may contain": not counted as a false alert
    for (const tr of (manifest.get(rec.source_id ?? row.id)?.truth?.traces ?? [])) traces.add(tr);
    s.danger = DEFAULT.filter((a) => t.allergens.includes(a));
    s.hit = s.danger.filter((a) => p.matched.includes(a));
    // "may contain" traces are neither a positive nor a negative (the app may legitimately warn on them)
    s.negatives = DEFAULT.filter((a) => !t.allergens.includes(a) && !traces.has(a));
    s.fp = s.negatives.filter((a) => p.matched.includes(a));
    const txt = t.ingredients_text ?? '';
    s.negClean = s.negatives.filter((a) => !TEXT_WORDS[a].test(txt));
    s.fpClean = s.negClean.filter((a) => p.matched.includes(a));
  }
  if (t.ingredients_text) s.cer = cer(t.ingredients_text, row.text);
  if (t.name) s.nameCer = cer(t.name, row.text);
  if (rec.category === 'medicine') s.isMed = p.kind === 'medicine';
  else if (rec.category && rec.category.startsWith('food')) s.notMed = p.kind === 'medicine'; // food called medicine (lower is better)
  if (row.second_pass !== undefined) s.secondPass = row.second_pass;
  if (t.strength) {
    s.strengthInText = normDose(row.text).includes(normDose(t.strength));
    const want = numeric(t.strength);
    // the app puts per-unit strength in the 'spec' field (规格); naive baseline has only 'dose'
    const got = [p.spec, p.dose, ...(p.dosages ?? [])].filter(Boolean).flatMap(numeric);
    s.strengthExact = want.length > 0 && want.every((x) => got.includes(x));
  }
  if (rec.category === 'menu') {
    s.isMenu = p.kind === 'menu';
    if (t.prices_visible === 'yes') s.priceFound = p.prices > 0;
  }
  if (t.expiry) {
    s.expiryExact = p.expiry === t.expiry;
    s.wrongDate = !!p.expiry && p.expiry !== t.expiry;
    // a wrong date spoken as certain (not prefixed 日期不确定); v1/pipeline have no confidence field = certain
    s.wrongDateConfident = s.wrongDate && p.expiryConfidence !== 'low';
    s.falseExpired = t.status !== 'expired' && p.alerts.includes('expired');
    s.lowConfidence = p.expiryConfidence === 'low';
    s.monthOnly = p.expiryPrecision === 'month';
    s.statusTruth = t.status;
    if (t.status !== 'ok') {
      s.expiryAlert = p.alerts.includes(t.status) || p.alerts.includes('expired') || p.alerts.includes('soon');
      // also counts the cautious warnings: 日期不确定 / 日期可能读不全
      s.expiryOrCheckAlert = s.expiryAlert || p.alerts.includes('date-uncertain') || p.alerts.includes('date-unconfirmed');
    }
    else s.falseExpiryAlert = p.alerts.includes('expired') || p.alerts.includes('soon');
    s.style = t.style;
  }
  if (t.dose) s.doseExact = !!p.dose && normDose(p.dose).includes(normDose(t.dose).replace(/^(用法用量:|dose:)/, ''));
  s.degradation = rec.degradations?.[0]?.type ?? 'none';
  return s;
}

function aggregate(rows) {
  const a = { n: rows.length };
  const dz = rows.filter((r) => r.danger);
  if (dz.length) {
    const pos = dz.flatMap((r) => r.danger);
    a.dangerRecall = wilson(dz.reduce((k, r) => k + r.hit.length, 0), pos.length);
    const imgPos = dz.filter((r) => r.danger.length);
    a.imageAlertRecall = wilson(imgPos.filter((r) => r.hit.length).length, imgPos.length);
    a.falseAlertRate = wilson(dz.reduce((k, r) => k + r.fp.length, 0), dz.reduce((k, r) => k + r.negatives.length, 0));
    a.falseAlertRateTextCleaned = wilson(dz.reduce((k, r) => k + r.fpClean.length, 0), dz.reduce((k, r) => k + r.negClean.length, 0));
    const imgNeg = dz.filter((r) => !r.danger.length);
    a.imageFalseAlert = wilson(imgNeg.filter((r) => r.fp.length).length, imgNeg.length);
    a.perAllergen = Object.fromEntries(
      DEFAULT.map((al) => [al, wilson(dz.filter((r) => r.hit.includes(al)).length, dz.filter((r) => r.danger.includes(al)).length)]),
    );
  }
  const cers = rows.map((r) => r.cer).filter((x) => x != null);
  if (cers.length) { a.cerMean = bootstrap(cers, 'mean'); a.cerMedian = bootstrap(cers, 'median'); }
  const ncers = rows.map((r) => r.nameCer).filter((x) => x != null);
  if (ncers.length) { a.nameCerMedian = bootstrap(ncers, 'median'); a.nameFound = wilson(ncers.filter((x) => x <= 0.2).length, ncers.length); }
  const prop = (key) => { const xs = rows.filter((r) => r[key] !== undefined && r[key] !== null); return xs.length ? wilson(xs.filter((r) => r[key]).length, xs.length) : undefined; };
  for (const key of ['isMed', 'notMed', 'strengthInText', 'strengthExact', 'isMenu', 'priceFound', 'expiryExact', 'wrongDate', 'wrongDateConfident', 'falseExpired', 'lowConfidence', 'monthOnly', 'expiryAlert', 'expiryOrCheckAlert', 'falseExpiryAlert', 'doseExact', 'yolo', 'secondPass']) {
    const v = prop(key);
    if (v) a[key] = v;
  }
  const tt = rows.map((r) => r.ttfa).filter((x) => x != null);
  if (tt.length) { a.ttfaMedian = bootstrap(tt, 'median'); a.ttfaP90 = bootstrap(tt, 0.9); a.totalMedian = bootstrap(rows.map((r) => r.total), 'median'); }
  const sr = rows.map((r) => r.secondRead).filter((x) => x != null);
  if (sr.length) { a.secondReadMedian = bootstrap(sr, 'median'); a.secondReadP90 = bootstrap(sr, 0.9); }
  return a;
}

const groupBy = (rows, f) => rows.reduce((m, r) => { const k = f(r); (m[k] ??= []).push(r); return m; }, {});
const metrics = { generated: new Date().toISOString(), variants: {} };
for (const set of ['main', 'hard', 'mm']) {
  for (const variant of ['baseline', 'v1', 'pipeline', 'prep', 'sparse', 'v2', 'ppocr', 'tesspp', 'ppv5', 'tessppv5']) {
    const rows = readJsonl(resolve(here, 'out', `${set}-${variant}.jsonl`)).map(scoreRow).filter(Boolean);
    if (!rows.length) continue;
    const key = `${set}-${variant}`;
    const g = {};
    g.all = aggregate(rows);
    for (const [k, v] of Object.entries(groupBy(rows, (r) => `${r.category}|${r.script}`))) g[`cat:${k}`] = aggregate(v);
    for (const [k, v] of Object.entries(groupBy(rows, (r) => r.category))) g[`cat:${k}`] = aggregate(v);
    for (const [k, v] of Object.entries(groupBy(rows, (r) => `${r.panel}|${r.script}`))) g[`panel:${k}`] = aggregate(v);
    if (set === 'mm') for (const [k, v] of Object.entries(groupBy(rows, (r) => r.category))) g[`cat:${k}`] = aggregate(v);
    if (set === 'hard') {
      for (const [k, v] of Object.entries(groupBy(rows, (r) => r.kind))) g[`kind:${k}`] = aggregate(v);
      for (const [k, v] of Object.entries(groupBy(rows.filter((r) => r.kind === 'stamp'), (r) => r.style))) g[`style:${k}`] = aggregate(v);
      for (const [k, v] of Object.entries(groupBy(rows, (r) => `${r.kind}|${r.degradation}`))) g[`deg:${k}`] = aggregate(v);
      for (const [k, v] of Object.entries(groupBy(rows.filter((r) => r.kind === 'stamp'), (r) => r.script))) g[`stamp-script:${k}`] = aggregate(v);
    }
    metrics.variants[key] = g;
  }
}
writeFileSync(resolve(here, 'out', 'metrics.json'), JSON.stringify(metrics, null, 1));
console.log('wrote eval/out/metrics.json', Object.keys(metrics.variants));
