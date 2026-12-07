import { mkdir } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

const out = '/opt/cursor/artifacts';
await mkdir(out, { recursive: true });
const chrome = '/usr/bin/google-chrome-stable';

async function open(width, height, extraArgs = []) {
  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', ...extraArgs],
  });
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.log('PAGEERROR', error.message));
  await page.setViewport({ width, height, deviceScaleFactor: width < 500 ? 2 : 1 });
  await page.goto('http://127.0.0.1:47291/', { waitUntil: 'networkidle0' });
  return { browser, page };
}

async function clickText(page, text) {
  await page.evaluate((label) => {
    const button = [...document.querySelectorAll('button')].find((element) => element.textContent.includes(label));
    if (!button) throw new Error(`missing ${label}`);
    button.click();
  }, text);
}

const desk = await open(1280, 900);
await desk.page.screenshot({ path: `${out}/lumen-home-desktop.png` });
await clickText(desk.page, '药盒，7天内到期');
await desk.page.waitForFunction(() => document.body.innerText.includes('不是用药建议'), { timeout: 90000 });
await desk.page.evaluate(() => document.getElementById('result-title')?.scrollIntoView({ block: 'start' }));
await desk.page.screenshot({ path: `${out}/lumen-danger-desktop.png` });
await desk.browser.close();
console.log('desktop danger saved');

const phone = await open(390, 844);
await phone.page.screenshot({ path: `${out}/lumen-home-mobile.png` });
await clickText(phone.page, '药盒，7天内到期');
await phone.page.waitForFunction(() => document.body.innerText.includes('安全提醒'), { timeout: 90000 });
await phone.page.evaluate(() => document.getElementById('result-title')?.scrollIntoView({ block: 'start' }));
await phone.page.screenshot({ path: `${out}/lumen-danger-mobile.png` });
await phone.browser.close();
console.log('mobile danger saved');

const cam = await open(1280, 900, [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  '--use-file-for-fake-video-capture=/tmp/frame-left.y4m',
]);
await clickText(cam.page, '打开相机');
await cam.page.waitForFunction(() => {
  const guide = document.querySelector('.guide');
  return Boolean(guide && guide.textContent && guide.textContent.trim().length > 0);
}, { timeout: 20000 });
const hint = await cam.page.$eval('.guide', (node) => node.textContent);
console.log('guide', hint);
await cam.page.screenshot({ path: `${out}/lumen-framing-desktop.png` });
await cam.browser.close();

const camPhone = await open(390, 844, [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  '--use-file-for-fake-video-capture=/tmp/frame-left.y4m',
]);
await clickText(camPhone.page, '打开相机');
await camPhone.page.waitForFunction(() => {
  const guide = document.querySelector('.guide');
  return Boolean(guide && guide.textContent && guide.textContent.trim().length > 0);
}, { timeout: 20000 });
await camPhone.page.screenshot({ path: `${out}/lumen-framing-mobile.png` });
await camPhone.browser.close();
console.log('framing saved');
