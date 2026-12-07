import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

function walk(dir: string, base = dir): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) files.push(...walk(full, base));
    else files.push(`/${relative(base, full).split('\\').join('/')}`);
  }
  return files;
}

function lumenServiceWorker(): Plugin {
  return {
    name: 'lumen-service-worker',
    apply: 'build',
    closeBundle() {
      const dist = join(process.cwd(), 'dist');
      const assets = walk(dist).filter((file) => {
        if (file.endsWith('/sw.js')) return false;
        if (file.includes('transformers.web') || file.includes('asyncify') || file.includes('jsep')) return false;
        // PP-OCR (21 MB) is fetched after the first photo and cached at runtime, not on install
        if (file.includes('/models/ppocr/')) return false;
        return true;
      });
      const relative = assets.map((file) => (file.startsWith('/') ? file.slice(1) : file));
      const source = `const CACHE=${JSON.stringify(`lumen-${Date.now()}`)};
const ASSETS=${JSON.stringify(relative)};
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
`;
      writeFileSync(join(dist, 'sw.js'), source);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), lumenServiceWorker()],
  server: { host: '0.0.0.0', port: 47291, strictPort: true },
  preview: { host: '0.0.0.0', port: 47291, strictPort: true },
  build: { chunkSizeWarningLimit: 4000 },
  optimizeDeps: { exclude: ['@huggingface/transformers'] },
});
