import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
page.on('console', (message) => {
  if (message.type() === 'error') console.log('CONSOLE', message.text());
});
await page.setViewport({ width: 1280, height: 900 });
await page.goto('http://127.0.0.1:47291/', { waitUntil: 'networkidle0' });
await page.evaluate(() => {
  const button = [...document.querySelectorAll('button')].find((element) => element.textContent.includes('故意模糊'));
  button.click();
});
await page.waitForFunction(() => document.querySelector('section.panel')?.getAttribute('aria-busy') === 'true');
await page.waitForFunction(() => document.querySelector('section.panel')?.getAttribute('aria-busy') === 'false', { timeout: 90000 });
await new Promise((resolve) => setTimeout(resolve, 400));
const text = await page.evaluate(() => document.querySelector('section.panel')?.innerText ?? '');
console.log(text.slice(0, 2000));
await browser.close();
