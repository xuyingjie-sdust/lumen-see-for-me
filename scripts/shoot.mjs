import { mkdir } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

const out = '/opt/cursor/artifacts';
await mkdir(out, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const page = await browser.newPage();
page.on('pageerror', (error) => console.log('PAGEERROR', error.message));
page.on('console', (message) => {
  if (message.type() === 'error') console.log('CONSOLE', message.text());
});

async function clickText(text) {
  await page.evaluate((label) => {
    const button = [...document.querySelectorAll('button')].find((element) => element.textContent.includes(label));
    if (!button) throw new Error(`missing button: ${label}`);
    button.click();
  }, text);
}

async function waitForText(text) {
  await page.waitForFunction((needle) => document.body.innerText.includes(needle), { timeout: 90000 }, text);
}

async function shot(name) {
  await page.evaluate(() => document.getElementById('result-title')?.scrollIntoView({ block: 'start' }));
  await new Promise((resolve) => setTimeout(resolve, 250));
  await page.screenshot({ path: `${out}/${name}` });
  console.log('saved', name);
}

await page.setViewport({ width: 1280, height: 900 });
await page.goto('http://127.0.0.1:47291/', { waitUntil: 'networkidle0' });
await page.screenshot({ path: `${out}/lumen-home-desktop.png` });
console.log('saved lumen-home-desktop.png');

await clickText('药盒，7天内到期');
await waitForText('不是用药建议');
await shot('lumen-medicine-desktop.png');

await clickText('已过期，含花生');
await waitForText('已经过期');
await shot('lumen-expired-desktop.png');

await clickText('咖啡菜单');
await waitForText('18元');
await shot('lumen-menu-desktop.png');

await clickText('故意模糊');
await waitForText('不会猜测');
await shot('lumen-blurry-desktop.png');

await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await page.goto('http://127.0.0.1:47291/', { waitUntil: 'networkidle0' });
await page.screenshot({ path: `${out}/lumen-home-mobile.png` });
console.log('saved lumen-home-mobile.png');
await clickText('药盒，7天内到期');
await waitForText('安全提醒');
await shot('lumen-medicine-mobile.png');

await browser.close();
console.log('ok');
