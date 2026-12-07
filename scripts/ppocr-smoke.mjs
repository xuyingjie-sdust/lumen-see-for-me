// smoke: open the built app, read sample 1, confirm PP-OCR models load and the second read finishes without errors
import { createRequire } from 'node:module';
const require = createRequire('/workspace/lumen-see-for-me/package.json');
const puppeteer = require('puppeteer-core');
const URL0 = process.argv[2] ?? 'http://127.0.0.1:47298/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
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
await page.evaluate((i) => document.querySelectorAll('button.sample')[i].click(), Number(process.argv[3] ?? 0));
await page.waitForFunction(() => true);
const until = Date.now() + 150000;
while (Date.now() < until && !(await page.evaluate(() => document.documentElement.dataset.secondRead))) await new Promise((r) => setTimeout(r, 1000));
console.log('secondRead chars', await page.evaluate(() => document.documentElement.dataset.secondRead), 'elapsed ms', Date.now() - t0, 'utterances', said.length, 'second read spoken', said.some((s) => /^第二遍|^Second read/.test(s)));
await browser.close();
