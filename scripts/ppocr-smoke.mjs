// smoke: open the built app, read a sample (or upload argv[4]), confirm PP-OCR models load and the second read finishes
// without errors; prints the peak RSS of the largest Chrome process (the renderer / worker host) while it runs.
//   node scripts/ppocr-smoke.mjs <url> <sampleIndex> [imagePath]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire('/workspace/lumen-see-for-me/package.json');
const puppeteer = require('puppeteer-core');
const URL0 = process.argv[2] ?? 'http://127.0.0.1:47298/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
const root = browser.process().pid;
let peakProc = 0;
let peakTotal = 0;
const sample = () => {
  try {
    const rows = execSync(`ps -o pid=,ppid=,rss= -e`).toString().trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
    const kids = new Set([root]);
    for (let grew = true; grew; ) { grew = false; for (const [pid, ppid] of rows) if (kids.has(ppid) && !kids.has(pid)) { kids.add(pid); grew = true; } }
    const rss = rows.filter(([pid]) => kids.has(pid)).map(([, , r]) => r);
    peakProc = Math.max(peakProc, ...rss);
    peakTotal = Math.max(peakTotal, rss.reduce((a, b) => a + b, 0));
  } catch {}
};
const sampler = setInterval(sample, 300);
const said = [];
await page.exposeFunction('__said', (t) => { said.push(t); console.log('SAY', t.slice(0, 160)); });
await page.evaluateOnNewDocument(() => {
  class U { constructor(t) { this.text = t; } }
  window.SpeechSynthesisUtterance = U;
  const synth = { speaking: false, pending: false, paused: false, getVoices: () => [], cancel() {}, pause() {}, resume() {}, addEventListener() {},
    speak(u) { window.__said(u.text); setTimeout(() => { u.onstart?.(); u.onend?.(); }, 50); } };
  Object.defineProperty(window, 'speechSynthesis', { value: synth });
});
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Parameter not found')) console.log('CONSOLE', m.text()); });
page.on('response', (r) => { if (r.url().includes('ppocr') || r.url().includes('esearch')) console.log('RESP', r.status(), r.url().replace(URL0, ''), r.headers()['content-length'] ?? ''); });
await page.goto(URL0, { waitUntil: 'networkidle0' });
const t0 = Date.now();
if (process.argv[4]) {
  const input = await page.$('input[type=file]');
  await input.uploadFile(process.argv[4]);
} else await page.evaluate((i) => document.querySelectorAll('button.sample')[i].click(), Number(process.argv[3] ?? 0));
await page.waitForFunction(() => true);
const until = Date.now() + 150000;
while (Date.now() < until && !(await page.evaluate(() => document.documentElement.dataset.secondRead))) await new Promise((r) => setTimeout(r, 1000));
console.log('secondRead chars', await page.evaluate(() => document.documentElement.dataset.secondRead), 'elapsed ms', Date.now() - t0, 'utterances', said.length, 'second read spoken', said.some((s) => /^第二遍|^Second read/.test(s)));
clearInterval(sampler);
console.log('peak chrome process MB', Math.round(peakProc / 1024), 'peak chrome total MB', Math.round(peakTotal / 1024));
console.log('page alive', await page.evaluate(() => document.body.childElementCount > 0).catch(() => false));
await browser.close();
