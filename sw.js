const CACHE="lumen-1796670288917";
const ASSETS=["assets/atkinson-hyperlegible-latin-400-normal-BbWidj28.woff","assets/atkinson-hyperlegible-latin-400-normal-BrHNak5F.woff2","assets/atkinson-hyperlegible-latin-700-normal-BK6Glc0m.woff","assets/atkinson-hyperlegible-latin-700-normal-GZI4o3u0.woff2","assets/index-B4BbIkM1.js","assets/index-MHlwFN96.css","assets/ort.bundle.min-BCxYaxYk.js","assets/ort.bundle.min-OfoG_cy9.mjs","favicon.svg","icons/icon-192.png","icons/icon-512.png","index.html","manifest.webmanifest","models/ppocr/det.onnx","models/ppocr/dict.txt","models/ppocr/rec.onnx","models/yolov8n.onnx","ort/ort-wasm-simd-threaded.wasm","samples/biscuit-label.png","samples/blurry-label.png","samples/bus-sign.png","samples/cafe-menu.png","samples/letter.png","samples/medicine-soon.png","samples/shampoo.png","samples/snack-expired.png","tessdata/chi_sim.traineddata.gz","tessdata/eng.traineddata.gz","tesseract/tesseract-core-lstm.wasm.js","tesseract/tesseract-core-relaxedsimd-lstm.wasm.js","tesseract/tesseract-core-simd-lstm.wasm.js","tesseract/worker.min.js"];
function abs(path) {
  return new URL(path, self.location).href;
}
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS.map(abs))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});
function modelHost(host) {
  return host === 'cdn.jsdelivr.net' || host.endsWith('huggingface.co') || host.endsWith('.hf.co');
}
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.pathname.endsWith('/sw.js')) return;
  if (url.origin !== self.location.origin) {
    if (!modelHost(url.hostname)) return;
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request);
      if (hit) return hit;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })());
    return;
  }
  event.respondWith(
    caches.match(request).then((hit) => {
      if (hit) return hit;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      }).catch(() => (request.mode === 'navigate' ? caches.match(abs('index.html')) : Promise.reject()));
    }),
  );
});
