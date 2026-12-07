import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--use-file-for-fake-video-capture=/tmp/frame-left.y4m',
  ],
});
const page = await browser.newPage();
page.on('pageerror', (error) => console.log('PAGEERROR', error.message));
page.on('response', (response) => {
  if (response.status() >= 400) console.log('HTTP', response.status(), response.url());
});
await page.setViewport({ width: 1280, height: 900 });
await page.goto('http://127.0.0.1:47291/', { waitUntil: 'networkidle0' });
await page.evaluate(() => {
  const button = [...document.querySelectorAll('button')].find((element) => element.textContent.includes('打开相机'));
  button.click();
});
await new Promise((resolve) => setTimeout(resolve, 700));
const info = await page.evaluate(() => {
  const video = document.querySelector('video');
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 120;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(video, 0, 0, 160, 120);
  const data = ctx.getImageData(0, 0, 160, 120).data;
  let edges = 0;
  for (let y = 0; y < 120; y += 1) {
    for (let x = 1; x < 160; x += 1) {
      const a = data[(y * 160 + x) * 4];
      const b = data[(y * 160 + x - 1) * 4];
      if (Math.abs(a - b) > 42) edges += 1;
    }
  }
  return {
    edges,
    video: video ? { w: video.videoWidth, h: video.videoHeight, ready: video.readyState } : null,
    guide: document.querySelector('.guide')?.textContent ?? null,
    framing: document.documentElement.dataset.framing ?? null,
    sample: data.slice(0, 16).join(','),
  };
});
console.log(JSON.stringify(info, null, 2));
await page.screenshot({ path: '/opt/cursor/artifacts/lumen-framing-desktop.png' });
await browser.close();
