import { mkdir } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

const out = new URL('../shots/', import.meta.url).pathname;
await mkdir(out, { recursive: true });

const errors = [];
const browser = await puppeteer.launch({
  executablePath: '/opt/browser/chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
});

const page = await browser.newPage();
page.on('pageerror', (error) => errors.push(`PAGEERROR: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error' && !message.text().includes('Parameter not found')) {
    errors.push(`CONSOLE: ${message.text()}`);
  }
});

async function clickSample(title) {
  await page.waitForFunction(
    (needle) => [...document.querySelectorAll('button.sample')].some((b) => b.textContent.includes(needle)),
    { timeout: 15000 },
    title,
  );
  await page.evaluate((needle) => {
    const button = [...document.querySelectorAll('button.sample')].find((b) => b.textContent.includes(needle));
    if (!button) throw new Error(`missing sample ${needle}`);
    button.click();
  }, title);
}

async function waitForText(needle, timeout = 60000) {
  await page.waitForFunction((n) => document.body.innerText.includes(n), { timeout }, needle);
}

async function alertText() {
  return page.evaluate(() => [...document.querySelectorAll('.alert')].map((el) => el.innerText).join('\n---\n'));
}

await page.setViewport({ width: 1280, height: 900 });
await page.goto('http://127.0.0.1:47291/', { waitUntil: 'networkidle0' });
await page.screenshot({ path: `${out}/home.png`, fullPage: true });

await clickSample('药盒，7天内到期');
await waitForText('12月10日');
await page.evaluate(() => document.getElementById('result-title')?.scrollIntoView({ block: 'start' }));
await new Promise((r) => setTimeout(r, 400));
await page.screenshot({ path: `${out}/medicine-result.png`, fullPage: true });
console.log('medicine alerts:\n' + (await alertText()));

await clickSample('食品，已过期，含花生和牛奶');
await waitForText('花生');
await page.evaluate(() => document.getElementById('result-title')?.scrollIntoView({ block: 'start' }));
await new Promise((r) => setTimeout(r, 400));
await page.screenshot({ path: `${out}/snack-result.png`, fullPage: true });
console.log('snack alerts:\n' + (await alertText()));

const bodyText = await page.evaluate(() => document.body.innerText);
for (const marker of ['花生', '牛奶', '12月10日']) {
  console.log(bodyText.includes(marker) ? `FOUND: ${marker}` : `MISSING: ${marker}`);
}
console.log('--- errors ---');
console.log(errors.length ? errors.join('\n') : 'none');
await browser.close();
